package system

import (
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
)

func openURL(url string) error { return exec.Command("/usr/bin/open", url).Run() }

func pickFolderFallback(_, _ string, cause error) (string, error) { return "", cause }

func loginFile() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, "Library", "LaunchAgents", appID+".plist")
}

func (d *Desktop) StartsAtLogin() bool { return exists(loginFile()) }

func (d *Desktop) SetStartsAtLogin(enabled bool) error {
	return setLoginFile(loginFile(), launchAgent(d.executable), enabled)
}

var firstLanguage = regexp.MustCompile(`[A-Za-z]{2}[A-Za-z-]*`)

// Language asks the system settings: apps started from Finder have no LANG.
func Language() string {
	out, err := exec.Command("/usr/bin/defaults", "read", "-g", "AppleLanguages").Output()
	if err != nil {
		return environmentLanguage(os.Getenv)
	}
	return firstLanguage.FindString(string(out))
}

func musicFolder(home string) string { return filepath.Join(home, "Music") }
