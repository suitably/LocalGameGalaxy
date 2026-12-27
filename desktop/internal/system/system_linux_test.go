package system

import (
	"os"
	"strings"
	"testing"
)

func TestLinuxStartAtLoginFollowsTheApp(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	t.Setenv("APPIMAGE", "/old/Nexumia.AppImage")
	old, err := New()
	if err != nil {
		t.Fatal(err)
	}
	if err := old.RefreshLogin(); err != nil || old.StartsAtLogin() {
		t.Fatalf("must stay off: %v", err)
	}
	if err := old.SetStartsAtLogin(true); err != nil || !old.StartsAtLogin() {
		t.Fatalf("must be on: %v", err)
	}
	t.Setenv("APPIMAGE", "/new/Nexumia.AppImage")
	moved, _ := New()
	if err := moved.RefreshLogin(); err != nil {
		t.Fatal(err)
	}
	if content, _ := os.ReadFile(loginFile()); !strings.Contains(string(content), "/new/") {
		t.Errorf("not updated: %s", content)
	}
	for range 2 {
		if err := moved.SetStartsAtLogin(false); err != nil || moved.StartsAtLogin() {
			t.Fatalf("must be off: %v", err)
		}
	}
}
