//go:build !linux

package tray

// Available: Windows and macOS always have a place for the icon.
func Available() bool { return true }
