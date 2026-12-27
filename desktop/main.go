// Nexumia Host runs the companion server for people who host games on their own computer:
// an icon in the tray, a control page in the browser and the server as a child process.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"

	"github.com/suitably/LocalGameGalaxy/desktop/internal/app"
	"github.com/suitably/LocalGameGalaxy/desktop/internal/host"
	"github.com/suitably/LocalGameGalaxy/desktop/internal/locales"
	"github.com/suitably/LocalGameGalaxy/desktop/internal/panel"
	"github.com/suitably/LocalGameGalaxy/desktop/internal/system"
	"github.com/suitably/LocalGameGalaxy/desktop/internal/tray"
)

// version is set by packaging/build.sh.
var version = "dev"

const gameURL = "https://games.nexumia.de"

func main() {
	background := flag.Bool("background", false, "start without opening the control page")
	noTray := flag.Bool("no-tray", false, "run without a tray icon")
	selfTest := flag.Bool("self-test", false, "start the server once in an empty folder, check it and exit")
	showVersion := flag.Bool("version", false, "print the version and exit")
	flag.Parse()

	var err error
	switch {
	case *showVersion:
		fmt.Println(version)
	case *selfTest:
		err = runSelfTest()
	default:
		err = run(*background, *noTray)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "nexumia-host:", err)
		os.Exit(1)
	}
}

func newConfig(desktop *system.Desktop) (app.Config, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return app.Config{}, err
	}
	executable, err := os.Executable()
	if err != nil {
		return app.Config{}, err
	}
	// A link to the program does not lie next to the server.
	if resolved, err := filepath.EvalSymlinks(executable); err == nil {
		executable = resolved
	}
	return app.Config{
		Version:         version,
		GameURL:         gameURL,
		DataDir:         system.DataDir(runtime.GOOS, home, os.Getenv),
		DefaultMusicDir: system.DefaultMusicDir(home),
		ServerDirs:      host.ServerDirs(runtime.GOOS, executable, os.Getenv("NEXUMIA_SERVER_DIR")),
		System:          desktop,
	}, nil
}

func run(background, noTray bool) error {
	desktop, err := system.New()
	if err != nil {
		return err
	}
	config, err := newConfig(desktop)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(config.DataDir, 0o700); err != nil {
		return err
	}
	instance := filepath.Join(config.DataDir, "instance.json")
	lock, err := system.Lock(filepath.Join(config.DataDir, "instance.lock"))
	if err != nil {
		return err
	}
	if lock == nil {
		return showRunning(instance)
	}
	defer lock.Close()

	a := app.New(config)
	if err := desktop.RefreshLogin(); err != nil {
		a.Note("Start at login could not be updated: " + err.Error())
	}
	quit := make(chan struct{}, 1)
	askQuit := func() {
		select {
		case quit <- struct{}{}:
		default:
		}
	}
	var page *panel.Panel
	show := func() {
		if err := desktop.OpenURL(page.Link()); err != nil {
			a.Note("The browser could not be opened: " + err.Error())
		}
	}
	if page, err = panel.New(a, show, askQuit); err != nil {
		return err
	}
	if err := announce(instance, page); err != nil {
		return err
	}
	go func() {
		if err := page.Serve(); err != nil {
			a.Note("The control page ended: " + err.Error())
		}
	}()

	signals := make(chan os.Signal, 1)
	signal.Notify(signals, os.Interrupt, syscall.SIGTERM, syscall.SIGHUP)
	withTray := !noTray && tray.Available()
	ended := make(chan struct{})
	go func() {
		select {
		case <-quit:
		case <-signals:
		}
		page.Close()
		a.Stop()
		_ = os.Remove(instance)
		close(ended)
		if withTray {
			tray.Stop()
		}
	}()

	begin := func() {
		go a.Start()
		if !background {
			go show()
		}
	}
	if withTray {
		texts := locales.Load(system.Language())
		tray.Run(a, texts, tray.Actions{Show: show, Quit: askQuit}, begin)
		return nil
	}
	begin()
	<-ended
	return nil
}

// instanceInfo tells a second start of the app how to reach the first one. Only the user can
// read the file.
type instanceInfo struct {
	Address string `json:"address"`
	Key     string `json:"key"`
}

func announce(file string, page *panel.Panel) error {
	data, err := json.Marshal(instanceInfo{Address: page.Address(), Key: page.InstanceKey})
	if err != nil {
		return err
	}
	return host.WritePrivate(file, data)
}

// showRunning asks the app that already runs to show its page.
func showRunning(file string) error {
	var err error
	// The first instance may still be starting.
	for range 20 {
		if err = askToShow(file); err == nil {
			return nil
		}
		time.Sleep(250 * time.Millisecond)
	}
	return fmt.Errorf("the app is already running but does not answer: %w", err)
}

func askToShow(file string) error {
	data, err := os.ReadFile(file)
	if err != nil {
		return err
	}
	var info instanceInfo
	if err := json.Unmarshal(data, &info); err != nil {
		return err
	}
	request, err := http.NewRequest(http.MethodPost, "http://"+info.Address+"/instance/show", nil)
	if err != nil {
		return err
	}
	request.Header.Set("Authorization", "Bearer "+info.Key)
	client := http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil}}
	response, err := client.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusNoContent {
		return fmt.Errorf("answer %d", response.StatusCode)
	}
	return nil
}

// runSelfTest checks a package on its own system (CI): the server beside this program starts,
// accepts this run's token, gives a pairing code, starts the room listener, and ends.
func runSelfTest() error {
	desktop, err := system.New()
	if err != nil {
		return err
	}
	config, err := newConfig(desktop)
	if err != nil {
		return err
	}
	temp, err := os.MkdirTemp("", "nexumia-host-test-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(temp)
	config.DataDir = filepath.Join(temp, "data")
	config.DefaultMusicDir = filepath.Join(temp, "music")

	a := app.New(config)
	defer a.Stop()
	a.Start()
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	state, err := a.WaitFor(ctx, func(s app.State) bool {
		return s.State == host.Failed || (s.State == host.Running && s.Rooms)
	})
	if err == nil && state.State == host.Failed {
		err = errors.New("the server failed: " + string(state.Reason))
	}
	if err == nil {
		err = a.PairingCode(ctx)
	}
	if err != nil {
		return fmt.Errorf("%w (state %s, rooms %t)\n%s", err, state.State, state.Rooms, strings.Join(a.Log(), "\n"))
	}
	a.Stop()
	if state := a.State(); state.State != host.Stopped {
		return fmt.Errorf("the server did not stop: %s", state.State)
	}
	fmt.Println("self-test: server, pairing and room listener ok")
	return nil
}
