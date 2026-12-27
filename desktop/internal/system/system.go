// Package system is what differs between Windows, macOS and Linux: folders, browser, folder
// dialog, start at login, language and the lock that keeps the app to one instance.
package system

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"

	"github.com/ncruces/zenity"

	"github.com/suitably/LocalGameGalaxy/desktop/internal/app"
)

const (
	appID   = "de.nexumia.Host"
	appName = "Nexumia Host"
	// BackgroundFlag starts the app without opening its page.
	BackgroundFlag = "--background"
)

// Desktop implements app.System for this computer.
type Desktop struct{ executable string }

// New finds out how this app is started again: the AppImage file, not the program inside it,
// which lies in a folder that is gone after the run.
func New() (*Desktop, error) {
	if image := os.Getenv("APPIMAGE"); runtime.GOOS == "linux" && image != "" {
		return &Desktop{executable: image}, nil
	}
	executable, err := os.Executable()
	return &Desktop{executable: executable}, err
}

func (d *Desktop) OpenURL(url string) error { return openURL(url) }

func (d *Desktop) PickFolder(title, current string) (string, error) {
	dir, err := zenity.SelectFile(zenity.Title(title), zenity.Directory(),
		zenity.Filename(current+string(filepath.Separator)))
	if errors.Is(err, zenity.ErrCanceled) {
		return "", app.ErrCancelled
	}
	if err != nil {
		return pickFolderFallback(title, current, err)
	}
	return dir, nil
}

// RefreshLogin corrects the path of an app that starts at login and was moved since.
func (d *Desktop) RefreshLogin() error {
	if !d.StartsAtLogin() {
		return nil
	}
	return d.SetStartsAtLogin(true)
}

// DataDir is where the app keeps its settings and the server's files.
func DataDir(goos, home string, getenv func(string) string) string {
	switch goos {
	case "windows":
		if local := getenv("LOCALAPPDATA"); local != "" {
			return filepath.Join(local, appName)
		}
		return filepath.Join(home, "AppData", "Local", appName)
	case "darwin":
		return filepath.Join(home, "Library", "Application Support", appName)
	default:
		if data := getenv("XDG_DATA_HOME"); filepath.IsAbs(data) {
			return filepath.Join(data, "nexumia-host")
		}
		return filepath.Join(home, ".local", "share", "nexumia-host")
	}
}

// DefaultMusicDir is a folder of the app in the user's music folder.
func DefaultMusicDir(home string) string { return filepath.Join(musicFolder(home), "Nexumia") }

// The language of the system in the variables that programs on Unix read, first match wins.
func environmentLanguage(getenv func(string) string) string {
	for _, name := range []string{"LC_ALL", "LC_MESSAGES", "LANG"} {
		if value := getenv(name); value != "" {
			return value
		}
	}
	return ""
}
