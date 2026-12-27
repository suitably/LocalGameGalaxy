// Package panel serves the app's control page on this computer only: status, start and stop,
// song folder, settings and log. The browser shows it, so the app brings no web engine.
package panel

import (
	"context"
	"crypto/subtle"
	"embed"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/suitably/LocalGameGalaxy/desktop/internal/app"
	"github.com/suitably/LocalGameGalaxy/desktop/internal/host"
	"github.com/suitably/LocalGameGalaxy/desktop/internal/locales"
)

//go:embed static
var static embed.FS

const (
	cookieName = "nexumia_host"
	// Another web page cannot send this header without permission, which is never given.
	actionHeader = "X-Nexumia-Host"
	linkLifetime = time.Minute
)

// Host is what the page can do.
type Host interface {
	State() app.State
	Log() []string
	Start()
	Stop()
	OpenGame(ctx context.Context) error
	PickMusicDir(title string) error
	SetMusicDir(dir string) error
	SetPort(port int) error
	SetStartsAtLogin(enabled bool) error
}

// Panel is one running control page.
type Panel struct {
	host     Host
	listener net.Listener
	server   *http.Server
	// session is the cookie's value for this run of the app; it is never in a link.
	session string
	// InstanceKey lets a second start of the app ask this one to show its page.
	InstanceKey string
	show        func()
	quit        func()

	mu    sync.Mutex
	links map[string]time.Time
}

// New listens on a free loopback port. show opens the page in the browser, quit ends the app.
func New(actions Host, show, quit func()) (*Panel, error) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	p := &Panel{
		host: actions, listener: listener, session: host.NewToken(), InstanceKey: host.NewToken(),
		show: show, quit: quit, links: map[string]time.Time{},
	}
	p.server = &http.Server{Handler: p.handler(), ReadHeaderTimeout: 5 * time.Second}
	return p, nil
}

// Serve runs until Close.
func (p *Panel) Serve() error {
	if err := p.server.Serve(p.listener); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

// Close lets a running answer finish: "Quit" is pressed on the page itself.
func (p *Panel) Close() {
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	_ = p.server.Shutdown(ctx)
}

// Address is host and port of the page.
func (p *Panel) Address() string { return p.listener.Addr().String() }

// Link returns an address that opens the page once. The code is worth nothing afterwards, so
// it may stay in the browser's history.
func (p *Panel) Link() string {
	code := host.NewToken()
	p.mu.Lock()
	defer p.mu.Unlock()
	p.links[code] = time.Now().Add(linkLifetime)
	return "http://" + p.Address() + "/open?code=" + code
}

func (p *Panel) redeem(code string) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	expires, ok := p.links[code]
	delete(p.links, code)
	for other, end := range p.links {
		if time.Now().After(end) {
			delete(p.links, other)
		}
	}
	return ok && time.Now().Before(expires)
}

func (p *Panel) handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /open", p.open)
	mux.HandleFunc("POST /instance/show", p.showAgain)

	files, err := fs.Sub(static, "static")
	if err != nil {
		panic(err)
	}
	pages := http.NewServeMux()
	pages.Handle("GET /", http.FileServerFS(files))
	pages.Handle("GET /locales/", http.StripPrefix("/locales/", http.FileServerFS(locales.Files)))
	pages.HandleFunc("GET /api/state", func(w http.ResponseWriter, _ *http.Request) { answer(w, p.host.State()) })
	pages.HandleFunc("GET /api/log", func(w http.ResponseWriter, _ *http.Request) { answer(w, p.host.Log()) })
	p.action(pages, "start", func(*http.Request, input) error { p.host.Start(); return nil })
	p.action(pages, "stop", func(*http.Request, input) error { p.host.Stop(); return nil })
	p.action(pages, "open-game", func(r *http.Request, _ input) error {
		if err := p.host.OpenGame(r.Context()); err != nil {
			return errOpen
		}
		return nil
	})
	p.action(pages, "pick-folder", func(_ *http.Request, in input) error { return p.host.PickMusicDir(in.Title) })
	p.action(pages, "folder", func(_ *http.Request, in input) error { return p.host.SetMusicDir(in.Path) })
	p.action(pages, "port", func(_ *http.Request, in input) error { return p.host.SetPort(in.Port) })
	p.action(pages, "login", func(_ *http.Request, in input) error { return p.host.SetStartsAtLogin(in.Enabled) })
	p.action(pages, "quit", func(*http.Request, input) error { go p.quit(); return nil })
	mux.Handle("/", p.signedIn(pages))
	return p.guard(mux)
}

// guard refuses requests under another name (DNS rebinding) and sets the headers of all answers.
func (p *Panel) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != p.Address() {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}
		header := w.Header()
		header.Set("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
		header.Set("X-Content-Type-Options", "nosniff")
		header.Set("Referrer-Policy", "no-referrer")
		header.Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

func (p *Panel) hasSession(r *http.Request) bool {
	cookie, err := r.Cookie(cookieName)
	return err == nil && equal(cookie.Value, p.session)
}

func (p *Panel) signedIn(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !p.hasSession(r) {
			http.Error(w, "Open this page from the Nexumia Host app.", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (p *Panel) open(w http.ResponseWriter, r *http.Request) {
	// Some browsers load a link twice; the second time the session is already there.
	if !p.redeem(r.URL.Query().Get("code")) && !p.hasSession(r) {
		http.Error(w, "This link was used already. Open the page from the Nexumia Host app.", http.StatusUnauthorized)
		return
	}
	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: p.session, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode,
	})
	http.Redirect(w, r, "/", http.StatusSeeOther)
}

func (p *Panel) showAgain(w http.ResponseWriter, r *http.Request) {
	if !equal(r.Header.Get("Authorization"), "Bearer "+p.InstanceKey) {
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}
	p.show()
	w.WriteHeader(http.StatusNoContent)
}

// input is the body of an action; each action reads its own field.
type input struct {
	Path    string `json:"path"`
	Title   string `json:"title"`
	Port    int    `json:"port"`
	Enabled bool   `json:"enabled"`
}

var errOpen = errors.New("open")

func (p *Panel) action(mux *http.ServeMux, name string, run func(*http.Request, input) error) {
	mux.HandleFunc("POST /api/"+name, func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get(actionHeader) == "" {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}
		var in input
		err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64*1024)).Decode(&in)
		if err != nil && !errors.Is(err, io.EOF) {
			http.Error(w, "Bad request", http.StatusBadRequest)
			return
		}
		if err := run(r, in); err != nil {
			w.WriteHeader(http.StatusConflict)
			answer(w, map[string]string{"error": errorKey(err)})
			return
		}
		answer(w, p.host.State())
	})
}

// errorKey names the text the page shows ("error.<key>"), or "" for nothing to say.
func errorKey(err error) string {
	switch {
	case errors.Is(err, app.ErrCancelled):
		return ""
	case errors.Is(err, app.ErrNoDialog):
		return "no_dialog"
	case errors.Is(err, host.ErrPort):
		return "port"
	case errors.Is(err, host.ErrFolderComma):
		return "folder_comma"
	case errors.Is(err, host.ErrFolder):
		return "folder"
	case errors.Is(err, errOpen):
		return "open"
	default:
		return "other"
	}
}

func answer(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(value)
}

func equal(a, b string) bool { return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1 }
