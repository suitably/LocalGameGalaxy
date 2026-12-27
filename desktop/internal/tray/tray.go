// Package tray is the icon in the system tray or menu bar. It only calls app.App; without a
// tray (GNOME without an extension) everything is on the control page too.
package tray

import (
	"context"
	_ "embed"

	"fyne.io/systray"

	"github.com/suitably/LocalGameGalaxy/desktop/internal/app"
	"github.com/suitably/LocalGameGalaxy/desktop/internal/host"
	"github.com/suitably/LocalGameGalaxy/desktop/internal/locales"
)

//go:embed icons/template.png
var templateIcon []byte

// Actions are the menu items that do not belong to the app's state.
type Actions struct {
	Show func()
	Quit func()
}

type menu struct {
	app                                         *app.App
	texts                                       locales.Texts
	status, open, show, toggle, folder, atLogin *systray.MenuItem
	quit                                        *systray.MenuItem
}

// Run shows the icon and blocks until Stop. It must be called on the main thread (macOS).
// onReady runs when the menu exists.
func Run(a *app.App, texts locales.Texts, actions Actions, onReady func()) {
	systray.Run(func() {
		m := build(a, texts)
		m.refresh()
		a.OnChange(m.refresh)
		go m.listen(actions)
		onReady()
	}, nil)
}

// Stop ends Run.
func Stop() { systray.Quit() }

func build(a *app.App, texts locales.Texts) *menu {
	systray.SetTemplateIcon(templateIcon, icon)
	add := func(key string) *systray.MenuItem { return systray.AddMenuItem(texts[key], "") }
	m := &menu{app: a, texts: texts}
	m.status = add("state.stopped")
	m.status.Disable()
	systray.AddSeparator()
	m.open = add("action.open_game")
	m.show = add("action.show")
	systray.AddSeparator()
	m.toggle = add("action.start")
	m.folder = add("action.choose_folder")
	m.atLogin = systray.AddMenuItemCheckbox(texts["label.login"], "", false)
	systray.AddSeparator()
	m.quit = add("action.quit")
	return m
}

func (m *menu) refresh() {
	state := m.app.State()
	running := state.State == host.Running
	active := running || state.State == host.Starting
	m.status.SetTitle(m.texts["state."+string(state.State)])
	systray.SetTooltip(m.texts["app.name"] + ": " + m.texts["state."+string(state.State)])
	enable(m.open, running)
	enable(m.toggle, state.State != host.Stopping)
	if active {
		m.toggle.SetTitle(m.texts["action.stop"])
	} else {
		m.toggle.SetTitle(m.texts["action.start"])
	}
	if state.StartsAtLogin {
		m.atLogin.Check()
	} else {
		m.atLogin.Uncheck()
	}
}

func enable(item *systray.MenuItem, enabled bool) {
	if enabled {
		item.Enable()
	} else {
		item.Disable()
	}
}

func (m *menu) listen(actions Actions) {
	for {
		select {
		case <-m.open.ClickedCh:
			go func() {
				if m.app.OpenGame(context.Background()) != nil {
					actions.Show()
				}
			}()
		case <-m.show.ClickedCh:
			go actions.Show()
		case <-m.toggle.ClickedCh:
			go m.startOrStop()
		case <-m.folder.ClickedCh:
			go func() { m.chooseFolder(actions) }()
		case <-m.atLogin.ClickedCh:
			go func() { _ = m.app.SetStartsAtLogin(!m.app.State().StartsAtLogin) }()
		case <-m.quit.ClickedCh:
			go actions.Quit()
		}
	}
}

func (m *menu) startOrStop() {
	switch m.app.State().State {
	case host.Running, host.Starting:
		m.app.Stop()
	default:
		m.app.Start()
	}
}

// chooseFolder shows the page when the folder could not be set: it can say why, a menu cannot.
func (m *menu) chooseFolder(actions Actions) {
	if err := m.app.PickMusicDir(m.texts["label.songs"]); err != nil && err != app.ErrCancelled {
		m.app.Note("The song folder was not changed: " + err.Error())
		actions.Show()
	}
}
