package app

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/suitably/LocalGameGalaxy/desktop/internal/host"
)

type fakeSystem struct {
	picked  string
	err     error
	atLogin bool
}

func (f *fakeSystem) OpenURL(string) error                   { return f.err }
func (f *fakeSystem) PickFolder(_, _ string) (string, error) { return f.picked, f.err }
func (f *fakeSystem) StartsAtLogin() bool                    { return f.atLogin }
func (f *fakeSystem) SetStartsAtLogin(enabled bool) error    { f.atLogin = enabled; return f.err }

func newApp(t *testing.T, system *fakeSystem) (*App, Config) {
	dir := t.TempDir()
	config := Config{DataDir: filepath.Join(dir, "data"), DefaultMusicDir: filepath.Join(dir, "music"), System: system}
	return New(config), config
}

func TestChosenFolderAndPortAreKept(t *testing.T) {
	songs := t.TempDir()
	a, config := newApp(t, &fakeSystem{picked: songs})
	if got := a.State(); got.MusicDir != config.DefaultMusicDir || got.Port != host.DefaultPort {
		t.Errorf("defaults: %+v", got)
	}
	if err := errors.Join(a.PickMusicDir(""), a.SetPort(4000)); err != nil {
		t.Fatal(err)
	}
	if got := New(config).State(); got.MusicDir != songs || got.Port != 4000 || got.State != host.Stopped {
		t.Errorf("after a new start: %+v", got)
	}
	if err := a.SetPort(80); !errors.Is(err, host.ErrPort) {
		t.Errorf("port 80: %v", err)
	}
}

func TestReasonsBeforeTheStart(t *testing.T) {
	songs := t.TempDir()
	a, config := newApp(t, &fakeSystem{})
	a.Start()
	if got := a.State(); got.Reason != host.ServerMissing {
		t.Errorf("without a server: %+v", got)
	}
	server := t.TempDir()
	for _, name := range []string{"nexumia-server-linux", "nexumia-server-macos", "nexumia-server-win.exe"} {
		if err := os.WriteFile(filepath.Join(server, name), nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	config.ServerDirs = []string{server}
	a = New(config)
	if err := a.SetMusicDir(songs); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(songs); err != nil {
		t.Fatal(err)
	}
	a.Start()
	if got := a.State(); got.Reason != host.FolderMissing {
		t.Errorf("without the drive: %+v", got)
	}
	if _, err := os.Stat(songs); err == nil {
		t.Error("a chosen folder must not be created")
	}
}

func TestOpenGameNeedsARunningServer(t *testing.T) {
	a, _ := newApp(t, &fakeSystem{})
	if err := a.OpenGame(context.Background()); err == nil {
		t.Error("no error")
	}
}
