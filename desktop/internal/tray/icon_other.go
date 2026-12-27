//go:build !windows

package tray

import _ "embed"

//go:embed icons/icon.png
var icon []byte
