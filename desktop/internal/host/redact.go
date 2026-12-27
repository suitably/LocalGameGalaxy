package host

import (
	"regexp"
	"strings"
)

const hidden = "[hidden]"

var (
	// "🔑 Security Token:  abc"
	tokenLine = regexp.MustCompile(`(Security Token:\s*)\S+`)
	// one-time codes and tokens inside links
	querySecret = regexp.MustCompile(`([?&](?:code|token|apiKey)=)[^&\s]+`)
	// colours for a terminal
	colour = regexp.MustCompile("\x1b\\[[0-9;]*[A-Za-z]")
)

// Redact returns line as it may be shown and put into a problem report.
func Redact(line, token string) string {
	line = colour.ReplaceAllString(line, "")
	line = tokenLine.ReplaceAllString(line, "${1}"+hidden)
	line = querySecret.ReplaceAllString(line, "${1}"+hidden)
	if token != "" {
		line = strings.ReplaceAll(line, token, hidden)
	}
	return strings.TrimRight(line, " \t\r\n")
}
