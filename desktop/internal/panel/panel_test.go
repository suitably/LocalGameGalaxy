package panel

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/cookiejar"
	"strings"
	"testing"

	"github.com/suitably/LocalGameGalaxy/desktop/internal/app"
	"github.com/suitably/LocalGameGalaxy/desktop/internal/host"
)

type fakeHost struct {
	calls []string
	err   error
}

func (f *fakeHost) did(call string) error           { f.calls = append(f.calls, call); return f.err }
func (f *fakeHost) State() app.State                { return app.State{State: host.Running, Port: 3000} }
func (f *fakeHost) Log() []string                   { return []string{"line"} }
func (f *fakeHost) Start()                          { _ = f.did("start") }
func (f *fakeHost) Stop()                           { _ = f.did("stop") }
func (f *fakeHost) OpenGame(context.Context) error  { return f.did("open") }
func (f *fakeHost) PickMusicDir(title string) error { return f.did("pick " + title) }
func (f *fakeHost) SetMusicDir(dir string) error    { return f.did("folder " + dir) }
func (f *fakeHost) SetPort(int) error               { return f.did("port") }
func (f *fakeHost) SetStartsAtLogin(bool) error     { return f.did("login") }

type browser struct {
	*testing.T
	client http.Client
	base   string
}

func open(t *testing.T, fake *fakeHost) (*Panel, *browser, chan string) {
	t.Helper()
	events := make(chan string, 4)
	p, err := New(fake, func() { events <- "show" }, func() { events <- "quit" })
	if err != nil {
		t.Fatal(err)
	}
	go func() { _ = p.Serve() }()
	t.Cleanup(p.Close)
	jar, _ := cookiejar.New(nil)
	return p, &browser{T: t, client: http.Client{Jar: jar}, base: "http://" + p.Address()}, events
}

func (b *browser) do(method, path, body string, headers map[string]string) (int, string) {
	b.Helper()
	url := path
	if strings.HasPrefix(path, "/") {
		url = b.base + path
	}
	request, err := http.NewRequest(method, url, strings.NewReader(body))
	if err != nil {
		b.Fatal(err)
	}
	for name, value := range headers {
		if name == "Host" {
			request.Host = value
		}
		request.Header.Set(name, value)
	}
	response, err := b.client.Do(request)
	if err != nil {
		b.Fatal(err)
	}
	defer response.Body.Close()
	content, _ := io.ReadAll(response.Body)
	return response.StatusCode, string(content)
}

var action = map[string]string{actionHeader: "1"}

func TestOnlyTheLinkOpensThePage(t *testing.T) {
	p, b, _ := open(t, &fakeHost{})
	for _, path := range []string{"/", "/api/state", "/api/log", "/page.js", "/open?code=guess", "/open"} {
		if status, _ := b.do("GET", path, "", nil); status != http.StatusUnauthorized {
			t.Errorf("%s without a session: %d", path, status)
		}
	}
	link := p.Link()
	if status, body := b.do("GET", link, "", nil); status != 200 || !strings.Contains(body, "page.js") {
		t.Fatalf("link: %d %s", status, body)
	}
	for _, path := range []string{"/", "/page.js", "/style.css", "/icon.svg", "/locales/de.json", "/api/log"} {
		if status, _ := b.do("GET", path, "", nil); status != 200 {
			t.Errorf("%s: %d", path, status)
		}
	}
	_, other, _ := open(t, &fakeHost{})
	other.base = b.base
	if status, _ := other.do("GET", link, "", nil); status != http.StatusUnauthorized {
		t.Errorf("a used link opened the page in another browser: %d", status)
	}
}

func TestOtherWebPagesCannotAct(t *testing.T) {
	fake := &fakeHost{}
	p, b, _ := open(t, fake)
	b.do("GET", p.Link(), "", nil)
	if status, _ := b.do("POST", "/api/stop", "{}", nil); status != http.StatusForbidden {
		t.Errorf("without the header: %d", status)
	}
	if status, _ := b.do("GET", "/api/state", "", map[string]string{"Host": "evil.example"}); status != http.StatusForbidden {
		t.Errorf("under another name: %d", status)
	}
	if status, _ := b.do("GET", "/api/stop", "", action); status == 200 && len(fake.calls) > 0 {
		t.Error("GET must not act")
	}
	if len(fake.calls) != 0 {
		t.Errorf("calls = %q", fake.calls)
	}
}

func TestActions(t *testing.T) {
	fake := &fakeHost{}
	p, b, events := open(t, fake)
	b.do("GET", p.Link(), "", nil)
	for path, body := range map[string]string{
		"start": "", "stop": "{}", "open-game": "{}", "pick-folder": `{"title":"T"}`,
		"folder": `{"path":"/x"}`, "port": `{"port":4000}`, "login": `{"enabled":true}`,
	} {
		status, answer := b.do("POST", "/api/"+path, body, action)
		var state app.State
		if err := json.Unmarshal([]byte(answer), &state); status != 200 || err != nil || state.State != host.Running {
			t.Errorf("%s: %d %s", path, status, answer)
		}
	}
	if len(fake.calls) != 7 || !strings.Contains(strings.Join(fake.calls, "|"), "folder /x") {
		t.Errorf("calls = %q", fake.calls)
	}
	if status, _ := b.do("POST", "/api/port", "nonsense", action); status != http.StatusBadRequest {
		t.Errorf("bad body: %d", status)
	}
	b.do("POST", "/api/quit", "{}", action)
	if got := <-events; got != "quit" {
		t.Errorf("event = %s", got)
	}
}

func TestErrorsNameAText(t *testing.T) {
	for want, err := range map[string]error{
		"": app.ErrCancelled, "no_dialog": app.ErrNoDialog, "port": host.ErrPort,
		"folder": host.ErrFolder, "folder_comma": host.ErrFolderComma, "other": errors.New("x"),
	} {
		fake := &fakeHost{err: err}
		p, b, _ := open(t, fake)
		b.do("GET", p.Link(), "", nil)
		status, answer := b.do("POST", "/api/folder", "{}", action)
		var body struct{ Error string }
		if json.Unmarshal([]byte(answer), &body) != nil || status != http.StatusConflict || body.Error != want {
			t.Errorf("%v: %d %s", err, status, answer)
		}
	}
}

func TestSecondStartShowsThePage(t *testing.T) {
	p, b, events := open(t, &fakeHost{})
	if status, _ := b.do("POST", "/instance/show", "", nil); status != http.StatusForbidden {
		t.Errorf("without the key: %d", status)
	}
	if status, _ := b.do("POST", "/instance/show", "", map[string]string{"Authorization": "Bearer " + p.InstanceKey}); status != http.StatusNoContent {
		t.Errorf("with the key: %d", status)
	}
	if got := <-events; got != "show" {
		t.Errorf("event = %s", got)
	}
}
