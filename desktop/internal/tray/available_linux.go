package tray

import "github.com/godbus/dbus/v5"

// Available: the icon is a D-Bus service; without a session bus the library cannot end cleanly.
func Available() bool {
	_, err := dbus.SessionBus()
	return err == nil
}
