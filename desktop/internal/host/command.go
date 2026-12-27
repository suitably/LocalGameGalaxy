package host

import (
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// ErrServerMissing: the server's program is not next to the app.
var ErrServerMissing = errors.New("the Nexumia server is not installed")

// Launch is one run of the server.
type Launch struct {
	Program string
	Env     []string
	Dir     string
	Port    int
	// Token is the master token of this run. It lives in memory only: every start gets a
	// new one, paired browsers keep their own API keys.
	Token string
}

// ServerProgram is the file name in the release archives (server/release-scripts, release.yml).
func ServerProgram(goos string) string {
	switch goos {
	case "windows":
		return "nexumia-server-win.exe"
	case "darwin":
		return "nexumia-server-macos"
	default:
		return "nexumia-server-linux"
	}
}

// ListenerProgram is the room listener's file name in the release archives.
func ListenerProgram(goos string) string {
	if goos == "windows" {
		return "nexumia-listener.exe"
	}
	return "nexumia-listener"
}

// ServerDirs lists where the unpacked server archive may lie: $NEXUMIA_SERVER_DIR, in a
// macOS bundle Contents/Resources/server, else server/ next to the app.
func ServerDirs(goos, executable, override string) []string {
	if override != "" {
		return []string{override}
	}
	dir := filepath.Dir(executable)
	dirs := []string{filepath.Join(dir, "server")}
	if goos == "darwin" {
		dirs = append([]string{filepath.Join(dir, "..", "Resources", "server")}, dirs...)
	}
	return dirs
}

// FindServer returns the first folder that holds the server for this system.
func FindServer(goos string, dirs []string) (string, error) {
	for _, dir := range dirs {
		if isFile(filepath.Join(dir, ServerProgram(goos))) {
			return filepath.Abs(dir)
		}
	}
	return "", fmt.Errorf("%w (searched %s)", ErrServerMissing, strings.Join(dirs, ", "))
}

// NewToken returns a random secret that is safe in headers and links.
func NewToken() string {
	raw := make([]byte, 32)
	// crypto/rand.Read never fails (it ends the program instead).
	_, _ = rand.Read(raw)
	return base64.RawURLEncoding.EncodeToString(raw)
}

// Options is what BuildLaunch needs to know about this computer.
type Options struct {
	GOOS string
	// ServerDir holds the unpacked release archive; it may be read-only.
	ServerDir string
	// DataDir holds the server's config.json, state files and models.
	DataDir  string
	MusicDir string
	Port     int
	// Environ is the app's own environment (os.Environ).
	Environ []string
}

// BuildLaunch returns the program, environment and working folder of one server run.
func BuildLaunch(o Options) Launch {
	token := NewToken()
	own := map[string]string{
		"PORT":           strconv.Itoa(o.Port),
		"SECURITY_TOKEN": token,
		"CONFIG_PATH":    filepath.Join(o.DataDir, "config.json"),
		"MUSIC_DIR":      o.MusicDir,
		"MODELS_DIR":     filepath.Join(o.DataDir, "models"),
		// The app opens the browser itself, when the user asks for it.
		"NO_BROWSER": "true",
		"NODE_ENV":   "production",
	}
	if listener := filepath.Join(o.ServerDir, ListenerProgram(o.GOOS)); isFile(listener) {
		// The server starts and supervises the listener itself.
		own["ROOM_LISTENER_BIN"] = listener
		own["ROOM_LISTENER_DIR"] = filepath.Join(o.DataDir, "room-listener")
	}
	if o.GOOS == "darwin" {
		// Apps started from Finder do not see what Homebrew installed (yt-dlp, ffmpeg).
		own["PATH"] = withPaths(lookup(o.Environ, "PATH"), "/opt/homebrew/bin", "/usr/local/bin")
	}
	return Launch{
		Program: filepath.Join(o.ServerDir, ServerProgram(o.GOOS)),
		Env:     mergeEnv(o.Environ, own),
		Dir:     o.DataDir,
		Port:    o.Port,
		Token:   token,
	}
}

// dropped are variables of the user's own server set-up: the app decides these itself.
var dropped = map[string]bool{"TOKEN": true, "DIRECTORIES": true, "ENABLE_TUNNEL": true}

// mergeEnv returns base with the values of own. Names are compared without case, as Windows does.
func mergeEnv(base []string, own map[string]string) []string {
	merged := []string{}
	for _, entry := range base {
		name, _, _ := strings.Cut(entry, "=")
		_, replaced := own[strings.ToUpper(name)]
		if !replaced && !dropped[strings.ToUpper(name)] {
			merged = append(merged, entry)
		}
	}
	for name, value := range own {
		merged = append(merged, name+"="+value)
	}
	return merged
}

func lookup(environ []string, name string) string {
	for _, entry := range environ {
		if value, ok := strings.CutPrefix(entry, name+"="); ok {
			return value
		}
	}
	return ""
}

func withPaths(path string, extra ...string) string {
	parts := strings.Split(path, ":")
	for _, dir := range extra {
		known := false
		for _, part := range parts {
			known = known || part == dir
		}
		if !known {
			parts = append(parts, dir)
		}
	}
	return strings.Trim(strings.Join(parts, ":"), ":")
}

// PrepareData creates the data folder and puts the server's helper script there: the packaged
// server looks for scripts/align_lyrics.py in its working folder.
func PrepareData(serverDir, dataDir string) error {
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return err
	}
	script := filepath.Join("scripts", "align_lyrics.py")
	content, err := os.ReadFile(filepath.Join(serverDir, script))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	return WritePrivate(filepath.Join(dataDir, script), content)
}

func isFile(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.Mode().IsRegular()
}
