package system

import (
	"encoding/xml"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestDataDir(t *testing.T) {
	env := func(values map[string]string) func(string) string {
		return func(name string) string { return values[name] }
	}
	home := filepath.FromSlash("/home/a")
	for want, got := range map[string]string{
		"/home/a/.local/share/nexumia-host":                DataDir("linux", home, env(nil)),
		"/home/a/Library/Application Support/Nexumia Host": DataDir("darwin", home, env(nil)),
		"/home/a/AppData/Local/Nexumia Host":               DataDir("windows", home, env(nil)),
		"/local/Nexumia Host":                              DataDir("windows", home, env(map[string]string{"LOCALAPPDATA": "/local"})),
	} {
		if filepath.ToSlash(got) != want {
			t.Errorf("%q, want %q", got, want)
		}
	}
}

func TestXDGMusicFolder(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("paths of Linux")
	}
	for content, want := range map[string]string{
		"# c\nXDG_MUSIC_DIR=\"$HOME/Musik\"\n": "/h/Musik",
		"XDG_MUSIC_DIR=\"/data/music\"":        "/data/music",
		"XDG_MUSIC_DIR=\"$HOME/\"":             "/h/Music",
		"":                                     "/h/Music",
	} {
		if got := xdgMusicFolder(content, "/h"); got != want {
			t.Errorf("%q: %q, want %q", content, got, want)
		}
	}
}

func TestLoginEntries(t *testing.T) {
	entry := desktopEntry(`/home/a b/100% $x/Nexumia.AppImage`)
	if want := `Exec="/home/a b/100%% \\$x/Nexumia.AppImage" --background`; !strings.Contains(entry, want+"\n") {
		t.Errorf("desktop entry:\n%s", entry)
	}
	agent := launchAgent("/Applications/A & B.app/x")
	if !strings.Contains(agent, "/Applications/A &amp; B.app/x</string>") {
		t.Errorf("launch agent:\n%s", agent)
	}
	if err := xml.Unmarshal([]byte(agent), new(struct{ XMLName xml.Name })); err != nil {
		t.Error(err)
	}
	if got := runCommand(`C:\Program Files\n.exe`); got != `"C:\Program Files\n.exe" --background` {
		t.Error(got)
	}
}

func TestLock(t *testing.T) {
	file := filepath.Join(t.TempDir(), "lock")
	first, err := Lock(file)
	if err != nil || first == nil {
		t.Fatalf("first: %v, %v", first, err)
	}
	if second, err := Lock(file); err != nil || second != nil {
		t.Fatalf("second: %v, %v", second, err)
	}
	first.Close()
	third, err := Lock(file)
	if err != nil || third == nil {
		t.Fatalf("after the end of the first: %v, %v", third, err)
	}
	third.Close()
}
