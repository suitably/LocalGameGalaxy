package locales

import (
	"testing"

	"github.com/suitably/LocalGameGalaxy/desktop/internal/host"
)

func TestLanguagesHaveTheSameKeys(t *testing.T) {
	en, de := read("en"), read("de")
	for key, text := range en {
		if text == "" || de[key] == "" {
			t.Errorf("%s: missing text", key)
		}
	}
	for key := range de {
		if _, ok := en[key]; !ok {
			t.Errorf("%s: only in German", key)
		}
	}
}

func TestEveryStateAndReasonHasAText(t *testing.T) {
	en := read("en")
	for _, state := range []host.State{host.Stopped, host.Starting, host.Running, host.Stopping, host.Failed} {
		if en["state."+string(state)] == "" {
			t.Errorf("no text for state %s", state)
		}
	}
	for _, reason := range []host.Reason{host.ServerMissing, host.PortTaken, host.FolderMissing,
		host.NoAnswer, host.StartFailed, host.StoppedByItself} {
		if en["reason."+string(reason)] == "" {
			t.Errorf("no text for reason %s", reason)
		}
	}
}

func TestLoad(t *testing.T) {
	for tag, want := range map[string]string{
		"de": "Gestoppt", "de_AT.UTF-8": "Gestoppt", "DE-ch": "Gestoppt",
		"en-US": "Stopped", "fr-FR": "Stopped", "": "Stopped", "C": "Stopped",
	} {
		if got := Load(tag)["state.stopped"]; got != want {
			t.Errorf("Load(%q) = %q, want %q", tag, got, want)
		}
	}
}
