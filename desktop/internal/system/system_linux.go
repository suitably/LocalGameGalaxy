package system

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"github.com/suitably/LocalGameGalaxy/desktop/internal/app"
)

func openURL(url string) error {
	command := exec.Command("xdg-open", url)
	if err := command.Start(); err != nil {
		return err
	}
	go func() { _ = command.Wait() }()
	return nil
}

// KDE has kdialog where zenity is not installed.
func pickFolderFallback(title, current string, cause error) (string, error) {
	if !errors.Is(cause, exec.ErrNotFound) {
		return "", cause
	}
	kdialog, err := exec.LookPath("kdialog")
	if err != nil {
		return "", app.ErrNoDialog
	}
	out, err := exec.Command(kdialog, "--title", title, "--getexistingdirectory", current).Output()
	if exit := (*exec.ExitError)(nil); errors.As(err, &exit) && exit.ExitCode() == 1 {
		return "", app.ErrCancelled
	}
	return strings.TrimRight(string(out), "\n"), err
}

func loginFile() string {
	config, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(config, "autostart", appID+".desktop")
}

func (d *Desktop) StartsAtLogin() bool { return exists(loginFile()) }

func (d *Desktop) SetStartsAtLogin(enabled bool) error {
	return setLoginFile(loginFile(), desktopEntry(d.executable), enabled)
}

func Language() string { return environmentLanguage(os.Getenv) }

func musicFolder(home string) string {
	config, err := os.UserConfigDir()
	if err != nil {
		return filepath.Join(home, "Music")
	}
	// A missing file reads as empty and gives the default.
	content, _ := os.ReadFile(filepath.Join(config, "user-dirs.dirs"))
	return xdgMusicFolder(string(content), home)
}
