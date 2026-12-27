package system

import (
	"encoding/xml"
	"path/filepath"
	"regexp"
	"strings"
)

// What the "start at login" files say. Pure, so every system's entry is tested everywhere.

// desktopEntry is the XDG autostart file for Linux.
func desktopEntry(executable string) string {
	return strings.Join([]string{
		"[Desktop Entry]",
		"Type=Application",
		"Name=" + appName,
		"Exec=" + quoteExec(executable) + " " + BackgroundFlag,
		"Terminal=false",
		"X-GNOME-Autostart-enabled=true",
		"",
	}, "\n")
}

// quoteExec quotes a path for Exec= (Desktop Entry Specification, "The Exec key"): the string
// rules double each backslash of the quoting rules, a percent sign is doubled.
func quoteExec(path string) string {
	quoted := strings.NewReplacer(`\`, `\\\\`, `"`, `\\"`, "`", "\\\\`", `$`, `\\$`, `%`, `%%`).Replace(path)
	return `"` + quoted + `"`
}

// launchAgent is the property list for macOS.
func launchAgent(executable string) string {
	var path strings.Builder
	// Writing to a strings.Builder does not fail.
	_ = xml.EscapeText(&path, []byte(executable))
	return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>` + appID + `</string>
  <key>ProgramArguments</key>
  <array><string>` + path.String() + `</string><string>` + BackgroundFlag + `</string></array>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
`
}

// runCommand is the value of the Windows "Run" registry key.
func runCommand(executable string) string { return `"` + executable + `" ` + BackgroundFlag }

var musicLine = regexp.MustCompile(`(?m)^\s*XDG_MUSIC_DIR="([^"]*)"`)

// xdgMusicFolder reads the (translated) music folder from the content of user-dirs.dirs.
func xdgMusicFolder(userDirs, home string) string {
	if match := musicLine.FindStringSubmatch(userDirs); match != nil {
		dir := strings.Replace(match[1], "$HOME", home, 1)
		// The home folder itself means that the user has no music folder.
		if filepath.IsAbs(dir) && filepath.Clean(dir) != filepath.Clean(home) {
			return dir
		}
	}
	return filepath.Join(home, "Music")
}
