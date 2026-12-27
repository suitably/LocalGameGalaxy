package host

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

// DefaultPort is the port the web app looks for a server on this computer.
const DefaultPort = 3000

// Settings is what the user chose. An empty MusicDir means the default folder.
type Settings struct {
	MusicDir string `json:"musicDir,omitempty"`
	Port     int    `json:"port,omitempty"`
}

// Errors of a choice the server could not work with.
var (
	ErrPort   = errors.New("the port must be between 1024 and 65535")
	ErrFolder = errors.New("the folder does not exist")
	// The server reads MUSIC_DIR as a comma-separated list.
	ErrFolderComma = errors.New("the folder's path contains a comma")
)

// ValidPort reports whether a normal user may open the port.
func ValidPort(port int) bool { return port >= 1024 && port <= 65535 }

// CheckMusicDir says why a folder cannot be the song folder.
func CheckMusicDir(dir string) error {
	if strings.Contains(dir, ",") {
		return ErrFolderComma
	}
	info, err := os.Stat(dir)
	if err != nil || !info.IsDir() || !filepath.IsAbs(dir) {
		return ErrFolder
	}
	return nil
}

// LoadSettings reads the settings file. A missing file gives the defaults. A file that
// cannot be used is kept as "<name>.broken" and gives the defaults too.
func LoadSettings(file string) (Settings, error) {
	defaults := Settings{Port: DefaultPort}
	data, err := os.ReadFile(file)
	if errors.Is(err, fs.ErrNotExist) {
		return defaults, nil
	}
	if err != nil {
		return defaults, err
	}
	settings := defaults
	if err := json.Unmarshal(data, &settings); err != nil {
		return defaults, errors.Join(err, os.Rename(file, file+".broken"))
	}
	if !ValidPort(settings.Port) {
		settings.Port = DefaultPort
	}
	return settings, nil
}

// SaveSettings replaces the settings file in one step.
func SaveSettings(file string, settings Settings) error {
	data, err := json.MarshalIndent(settings, "", "  ")
	if err != nil {
		return err
	}
	return WritePrivate(file, append(data, '\n'))
}

// WritePrivate replaces a file in one step; only the user can read it.
func WritePrivate(file string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(file), 0o700); err != nil {
		return err
	}
	temp := file + ".tmp"
	if err := os.WriteFile(temp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(temp, file)
}
