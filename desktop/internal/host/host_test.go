package host

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestRedact(t *testing.T) {
	for line, want := range map[string]string{
		"🔑 Security Token:  abc123\r":                               "🔑 Security Token:  [hidden]",
		"👉 https://x.de/settings?pair=http%3A%2F%2Flocal&code=ab12": "👉 https://x.de/settings?pair=http%3A%2F%2Flocal&code=[hidden]",
		"GET /a?token=xyz&b=1":                                      "GET /a?token=[hidden]&b=1",
		"using s3cret here":                                         "using [hidden] here",
		"Port 3000":                                                 "Port 3000",
		"--> GET /health \x1b[32m200\x1b[0m 3ms":                    "--> GET /health 200 3ms",
	} {
		if got := Redact(line, "s3cret"); got != want {
			t.Errorf("Redact(%q) = %q, want %q", line, got, want)
		}
	}
}

func TestLineWriterJoinsChunksAndLimits(t *testing.T) {
	log := &logBook{}
	w := &lineWriter{log: log, token: "tok"}
	for _, chunk := range []string{"one\ntw", "o t", "ok\n", "last"} {
		if n, err := w.Write([]byte(chunk)); n != len(chunk) || err != nil {
			t.Fatalf("Write = %d, %v", n, err)
		}
	}
	w.flush()
	if got := log.all(); !slices.Equal(got, []string{"one", "two [hidden]", "last"}) {
		t.Errorf("log = %q", got)
	}
	for range logLines + 10 {
		log.add("x")
	}
	if got := len(log.all()); got != logLines {
		t.Errorf("%d lines kept", got)
	}
}

func TestSettings(t *testing.T) {
	file := filepath.Join(t.TempDir(), "sub", "settings.json")
	if s, err := LoadSettings(file); err != nil || s != (Settings{Port: DefaultPort}) {
		t.Fatalf("missing file: %+v, %v", s, err)
	}
	want := Settings{MusicDir: "/songs", Port: 4000}
	if err := SaveSettings(file, want); err != nil {
		t.Fatal(err)
	}
	if s, err := LoadSettings(file); err != nil || s != want {
		t.Fatalf("saved file: %+v, %v", s, err)
	}
	if err := os.WriteFile(file, []byte(`{"port": 80}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if s, _ := LoadSettings(file); s.Port != DefaultPort {
		t.Errorf("a port that is not allowed was used: %d", s.Port)
	}
	if err := os.WriteFile(file, []byte(`{`), 0o600); err != nil {
		t.Fatal(err)
	}
	if s, err := LoadSettings(file); err == nil || s.Port != DefaultPort {
		t.Errorf("broken file: %+v, %v", s, err)
	}
	if !isFile(file + ".broken") {
		t.Error("the broken file was not kept")
	}
}

func TestCheckMusicDir(t *testing.T) {
	dir := t.TempDir()
	comma := filepath.Join(dir, "a,b")
	if err := os.Mkdir(comma, 0o755); err != nil {
		t.Fatal(err)
	}
	for path, want := range map[string]error{
		dir: nil, comma: ErrFolderComma, filepath.Join(dir, "no"): ErrFolder, ".": ErrFolder, "": ErrFolder,
	} {
		if err := CheckMusicDir(path); !errors.Is(err, want) {
			t.Errorf("CheckMusicDir(%q) = %v, want %v", path, err, want)
		}
	}
}

func touch(t *testing.T, path string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("x"), 0o755); err != nil {
		t.Fatal(err)
	}
}

func TestFindServer(t *testing.T) {
	dir := t.TempDir()
	mac := ServerDirs("darwin", filepath.Join(dir, "N.app", "Contents", "MacOS", "host"), "")
	if _, err := FindServer("darwin", mac); !errors.Is(err, ErrServerMissing) {
		t.Fatalf("err = %v", err)
	}
	want := filepath.Join(dir, "N.app", "Contents", "Resources", "server")
	touch(t, filepath.Join(want, "nexumia-server-macos"))
	if got, err := FindServer("darwin", mac); err != nil || got != want {
		t.Errorf("FindServer = %q, %v", got, err)
	}
	if got := ServerDirs("windows", filepath.Join(dir, "host.exe"), "/x"); !slices.Equal(got, []string{"/x"}) {
		t.Errorf("override: %q", got)
	}
}

func TestBuildLaunch(t *testing.T) {
	server, data := t.TempDir(), t.TempDir()
	options := Options{
		GOOS: "windows", ServerDir: server, DataDir: data, MusicDir: "/songs", Port: 4000,
		Environ: []string{"Path=C:\\bin", "Port=1", "SECURITY_TOKEN=old", "TOKEN=old", "HOME=/h"},
	}
	first := BuildLaunch(options)
	if second := BuildLaunch(options); first.Token == second.Token || len(first.Token) < 40 {
		t.Error("every start needs its own token")
	}
	for _, entry := range []string{
		"PORT=4000", "SECURITY_TOKEN=" + first.Token, "MUSIC_DIR=/songs", "NO_BROWSER=true",
		"CONFIG_PATH=" + filepath.Join(data, "config.json"), "Path=C:\\bin", "HOME=/h",
	} {
		if !slices.Contains(first.Env, entry) {
			t.Errorf("missing in the environment: %s", entry)
		}
	}
	for _, entry := range first.Env {
		if strings.HasSuffix(entry, "=old") || entry == "Port=1" || strings.HasPrefix(entry, "ROOM_LISTENER") {
			t.Errorf("must not be in the environment: %s", entry)
		}
	}
	touch(t, filepath.Join(server, "nexumia-listener.exe"))
	if env := BuildLaunch(options).Env; !slices.Contains(env, "ROOM_LISTENER_BIN="+filepath.Join(server, "nexumia-listener.exe")) {
		t.Error("the listener is not passed on")
	}
}

func TestMacFindsHomebrew(t *testing.T) {
	launch := BuildLaunch(Options{GOOS: "darwin", Environ: []string{"PATH=/usr/bin:/usr/local/bin"}})
	if want := "PATH=/usr/bin:/usr/local/bin:/opt/homebrew/bin"; !slices.Contains(launch.Env, want) {
		t.Errorf("env = %q", launch.Env)
	}
}

func TestPrepareDataCopiesTheScript(t *testing.T) {
	server, data := t.TempDir(), filepath.Join(t.TempDir(), "data")
	if err := PrepareData(server, data); err != nil {
		t.Fatal(err)
	}
	touch(t, filepath.Join(server, "scripts", "align_lyrics.py"))
	for range 2 {
		if err := PrepareData(server, data); err != nil {
			t.Fatal(err)
		}
	}
	if !isFile(filepath.Join(data, "scripts", "align_lyrics.py")) {
		t.Error("the script is missing")
	}
}

func TestPairingURL(t *testing.T) {
	want := "https://games.nexumia.de/settings/connectivity?code=a%26b&pair=http%3A%2F%2Flocalhost%3A3000"
	if got := PairingURL("https://games.nexumia.de/", 3000, "a&b"); got != want {
		t.Errorf("PairingURL = %q", got)
	}
}
