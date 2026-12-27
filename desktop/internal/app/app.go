// Package app joins the parts: settings, the server's supervisor and what the system offers.
// The control page and the tray menu both call it, so they behave the same.
package app

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"sync"
	"time"

	"github.com/suitably/LocalGameGalaxy/desktop/internal/host"
)

// System is what differs between Windows, macOS and Linux.
type System interface {
	OpenURL(url string) error
	// PickFolder shows the system's folder dialog. ErrCancelled: the user closed it;
	// ErrNoDialog: this computer has none.
	PickFolder(title, current string) (string, error)
	StartsAtLogin() bool
	SetStartsAtLogin(enabled bool) error
}

var (
	ErrCancelled = errors.New("cancelled")
	ErrNoDialog  = errors.New("no folder dialog on this computer")
)

// Config is fixed for one run of the app.
type Config struct {
	Version string
	GameURL string
	// DataDir holds the app's settings and, in server/, the server's files.
	DataDir string
	// DefaultMusicDir is used, and created, until the user chooses a folder.
	DefaultMusicDir string
	// ServerDirs is where the unpacked server archive may lie.
	ServerDirs []string
	System     System
}

// State is what the control page and the tray show.
type State struct {
	State         host.State  `json:"state"`
	Reason        host.Reason `json:"reason"`
	Port          int         `json:"port"`
	Rooms         bool        `json:"rooms"`
	MusicDir      string      `json:"musicDir"`
	StartsAtLogin bool        `json:"startsAtLogin"`
	Version       string      `json:"version"`
}

// App is safe for use from several goroutines.
type App struct {
	config     Config
	supervisor *host.Supervisor

	mu        sync.Mutex
	settings  host.Settings
	listeners []func()
	// picking: at most one folder dialog is open.
	picking sync.Mutex
}

// New reads the settings. It starts nothing.
func New(config Config) *App {
	a := &App{config: config}
	a.supervisor = host.NewSupervisor(a.launch, a.changed)
	settings, err := host.LoadSettings(a.settingsFile())
	if err != nil {
		a.supervisor.Note("The settings could not be read, the defaults are used: " + err.Error())
	}
	a.settings = settings
	return a
}

// OnChange registers a function that is called after the state changed.
func (a *App) OnChange(listener func()) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.listeners = append(a.listeners, listener)
}

func (a *App) changed() {
	a.mu.Lock()
	listeners := append([]func(){}, a.listeners...)
	a.mu.Unlock()
	for _, listener := range listeners {
		listener()
	}
}

// State returns what the user interface shows now.
func (a *App) State() State {
	status := a.supervisor.Status()
	settings := a.currentSettings()
	return State{
		State:         status.State,
		Reason:        status.Reason,
		Port:          settings.Port,
		Rooms:         status.Rooms,
		MusicDir:      a.musicDir(settings),
		StartsAtLogin: a.config.System.StartsAtLogin(),
		Version:       a.config.Version,
	}
}

func (a *App) Log() []string { return a.supervisor.Log() }
func (a *App) Start()        { a.supervisor.Start() }
func (a *App) Stop()         { a.supervisor.Stop() }

// OpenGame opens the web app through a one-time pairing link. The web app skips the link when
// the browser already holds a key the server accepts.
func (a *App) OpenGame(ctx context.Context) error {
	port, code, err := a.supervisor.PairingCode(ctx)
	if err == nil {
		err = a.config.System.OpenURL(host.PairingURL(a.config.GameURL, port, code))
	}
	if err != nil {
		a.supervisor.Note("The game could not be opened: " + err.Error())
	}
	return err
}

// PickMusicDir lets the user choose the song folder in the system's dialog.
func (a *App) PickMusicDir(title string) error {
	if !a.picking.TryLock() {
		return ErrCancelled
	}
	defer a.picking.Unlock()
	dir, err := a.config.System.PickFolder(title, a.musicDir(a.currentSettings()))
	if err != nil {
		return err
	}
	return a.SetMusicDir(dir)
}

// SetMusicDir stores the song folder; a running server restarts with it.
func (a *App) SetMusicDir(dir string) error {
	if err := host.CheckMusicDir(dir); err != nil {
		return err
	}
	return a.update(func(s *host.Settings) { s.MusicDir = filepath.Clean(dir) })
}

// SetPort stores the server's port; a running server restarts on it.
func (a *App) SetPort(port int) error {
	if !host.ValidPort(port) {
		return host.ErrPort
	}
	return a.update(func(s *host.Settings) { s.Port = port })
}

// SetStartsAtLogin adds or removes the app from the programs that start with the computer.
func (a *App) SetStartsAtLogin(enabled bool) error {
	if err := a.config.System.SetStartsAtLogin(enabled); err != nil {
		a.supervisor.Note("Start at login could not be changed: " + err.Error())
		return err
	}
	a.changed()
	return nil
}

// Note adds a line of the app to the log.
func (a *App) Note(text string) { a.supervisor.Note(text) }

// PairingCode proves that the running server accepts this app (self-test).
func (a *App) PairingCode(ctx context.Context) error {
	_, _, err := a.supervisor.PairingCode(ctx)
	return err
}

func (a *App) update(change func(*host.Settings)) error {
	a.mu.Lock()
	next := a.settings
	change(&next)
	same := next == a.settings
	err := error(nil)
	if !same {
		if err = host.SaveSettings(a.settingsFile(), next); err == nil {
			a.settings = next
		}
	}
	a.mu.Unlock()
	if err != nil {
		a.supervisor.Note("The settings could not be saved: " + err.Error())
		return err
	}
	if same {
		return nil
	}
	a.changed()
	go a.supervisor.Restart()
	return nil
}

func (a *App) launch() (host.Launch, error) {
	settings := a.currentSettings()
	serverDir, err := host.FindServer(runtime.GOOS, a.config.ServerDirs)
	if err != nil {
		return host.Launch{}, &host.StartError{Reason: host.ServerMissing, Err: err}
	}
	music := a.musicDir(settings)
	if settings.MusicDir == "" {
		if err := os.MkdirAll(music, 0o755); err != nil {
			return host.Launch{}, &host.StartError{Reason: host.FolderMissing, Err: err}
		}
	}
	// A chosen folder is never created: it may be on a drive that is not connected.
	if err := host.CheckMusicDir(music); err != nil {
		return host.Launch{}, &host.StartError{Reason: host.FolderMissing, Err: err}
	}
	dataDir := filepath.Join(a.config.DataDir, "server")
	if err := host.PrepareData(serverDir, dataDir); err != nil {
		return host.Launch{}, err
	}
	return host.BuildLaunch(host.Options{
		GOOS:      runtime.GOOS,
		ServerDir: serverDir,
		DataDir:   dataDir,
		MusicDir:  music,
		Port:      settings.Port,
		Environ:   os.Environ(),
	}), nil
}

func (a *App) currentSettings() host.Settings {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.settings
}

func (a *App) musicDir(settings host.Settings) string {
	if settings.MusicDir != "" {
		return settings.MusicDir
	}
	return a.config.DefaultMusicDir
}

func (a *App) settingsFile() string { return filepath.Join(a.config.DataDir, "settings.json") }

// WaitFor returns when the server is in one of the states, or with an error after the time.
func (a *App) WaitFor(ctx context.Context, done func(State) bool) (State, error) {
	for {
		state := a.State()
		if done(state) {
			return state, nil
		}
		select {
		case <-ctx.Done():
			return state, ctx.Err()
		case <-time.After(200 * time.Millisecond):
		}
	}
}
