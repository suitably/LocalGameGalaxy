// Package locales holds the app's texts for the control page and the tray menu.
package locales

import (
	"embed"
	"encoding/json"
	"strings"
)

// Files is served to the control page as it is.
//
//go:embed *.json
var Files embed.FS

// Texts maps a key to its text in one language.
type Texts map[string]string

// Load returns the texts for a language tag such as "de-AT" or "de_DE.UTF-8"; English for
// every language the app does not have.
func Load(tag string) Texts {
	name := "en"
	if strings.HasPrefix(strings.ToLower(tag), "de") {
		name = "de"
	}
	return read(name)
}

func read(name string) Texts {
	texts := Texts{}
	data, err := Files.ReadFile(name + ".json")
	if err == nil {
		err = json.Unmarshal(data, &texts)
	}
	if err != nil {
		// The files are part of the program and tested.
		panic(err)
	}
	return texts
}
