package main

import (
	"encoding/json"
	"strings"
	"sync"
	"testing"
	"time"
)

type fakeGuest struct {
	mu     sync.Mutex
	frames []string
	closed chan struct{}
}

func newFakeGuest() *fakeGuest { return &fakeGuest{closed: make(chan struct{})} }

func (g *fakeGuest) Send(text string) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.frames = append(g.frames, text)
	return nil
}

func (g *fakeGuest) Close() {
	g.mu.Lock()
	defer g.mu.Unlock()
	select {
	case <-g.closed:
	default:
		close(g.closed)
	}
}

func (g *fakeGuest) got() []string {
	g.mu.Lock()
	defer g.mu.Unlock()
	return append([]string{}, g.frames...)
}

func (g *fakeGuest) waitClosed(t *testing.T) {
	t.Helper()
	select {
	case <-g.closed:
	case <-time.After(2 * time.Second):
		t.Fatal("guest was not closed")
	}
}

type fakeHost struct {
	mu     sync.Mutex
	frames []hostFrame
	closed bool
}

func (h *fakeHost) Send(raw []byte) error {
	var f hostFrame
	_ = json.Unmarshal(raw, &f)
	h.mu.Lock()
	defer h.mu.Unlock()
	h.frames = append(h.frames, f)
	return nil
}

func (h *fakeHost) Close() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.closed = true
}

// take returns the frames since the last call. The hub's writer sends them, so
// it queues a marker and waits until that arrived.
func (h *fakeHost) take(t *testing.T, hub *Hub) []hostFrame {
	t.Helper()
	hub.mu.Lock()
	hub.toHost(hostFrame{T: "marker"})
	hub.mu.Unlock()
	deadline := time.Now().Add(2 * time.Second)
	for {
		h.mu.Lock()
		if n := len(h.frames); n > 0 && h.frames[n-1].T == "marker" {
			out := h.frames[:n-1]
			h.frames = nil
			h.mu.Unlock()
			return out
		}
		h.mu.Unlock()
		if time.Now().After(deadline) {
			t.Fatal("host page received nothing")
		}
		time.Sleep(time.Millisecond)
	}
}

func send(h *Hub, host HostConn, f hostFrame) {
	raw, _ := json.Marshal(f)
	h.HostFrame(host, raw)
}

func admitted(t *testing.T, h *Hub, host *fakeHost, id string) (*fakeGuest, int) {
	t.Helper()
	g := newFakeGuest()
	peer, ok := h.AddGuest(g)
	if !ok {
		t.Fatal("guest refused")
	}
	h.GuestFrame(peer, "hello "+id)
	send(h, host, hostFrame{T: "admit", Peer: peer, ID: id})
	host.take(t, h)
	return g, peer
}

func TestHelloAdmitAndForwarding(t *testing.T) {
	h, host := NewHub(), &fakeHost{}
	h.HostConnected(host)
	if f := host.take(t, h); len(f) != 1 || f[0].T != "roster" || len(f[0].IDs) != 0 {
		t.Fatalf("roster for a new host page: %+v", f)
	}
	g := newFakeGuest()
	peer, _ := h.AddGuest(g)
	h.GuestFrame(peer, `{"room":"r1"}`)
	if f := host.take(t, h); len(f) != 1 || f[0].T != "hello" || f[0].Peer != peer || f[0].Data != `{"room":"r1"}` {
		t.Fatalf("hello: %+v", f)
	}
	h.GuestFrame(peer, "too early")
	if f := host.take(t, h); len(f) != 0 {
		t.Fatalf("frame before the welcome was forwarded: %+v", f)
	}
	send(h, host, hostFrame{T: "admit", Peer: peer, ID: "anna"})
	if got := g.got(); len(got) != 1 || got[0] != welcomeFrame {
		t.Fatalf("welcome: %v", got)
	}
	h.GuestFrame(peer, "move")
	if f := host.take(t, h); len(f) != 1 || f[0].T != "msg" || f[0].From != "anna" || f[0].Data != "move" {
		t.Fatalf("msg: %+v", f)
	}
	other, _ := admitted(t, h, host, "ben")
	send(h, host, hostFrame{T: "send", Data: "to all"})
	send(h, host, hostFrame{T: "send", To: []string{"ben", "nobody"}, Data: "to ben"})
	if got := g.got(); len(got) != 2 || got[1] != "to all" {
		t.Fatalf("anna received %v", got)
	}
	if got := other.got(); len(got) != 3 || got[2] != "to ben" {
		t.Fatalf("ben received %v", got)
	}
}

func TestDropAndLeft(t *testing.T) {
	h, host := NewHub(), &fakeHost{}
	h.HostConnected(host)
	host.take(t, h)
	g := newFakeGuest()
	peer, _ := h.AddGuest(g)
	h.GuestFrame(peer, "hello")
	send(h, host, hostFrame{T: "drop", Peer: peer})
	g.waitClosed(t)
	if f := host.take(t, h); len(f) != 1 || f[0].T != "hello" {
		t.Fatalf("a dropped guest must not produce a left: %+v", f)
	}
	_, annaPeer := admitted(t, h, host, "anna")
	h.GuestClosed(annaPeer)
	if f := host.take(t, h); len(f) != 1 || f[0].T != "left" || f[0].ID != "anna" {
		t.Fatalf("left: %+v", f)
	}
}

func TestSameIdReplacesOldConnectionWithoutLeft(t *testing.T) {
	h, host := NewHub(), &fakeHost{}
	h.HostConnected(host)
	old, _ := admitted(t, h, host, "anna")
	fresh, _ := admitted(t, h, host, "anna")
	old.waitClosed(t)
	if f := host.take(t, h); len(f) != 0 {
		t.Fatalf("reload must not report a left: %+v", f)
	}
	send(h, host, hostFrame{T: "send", To: []string{"anna"}, Data: "state"})
	if got := fresh.got(); got[len(got)-1] != "state" {
		t.Fatalf("new connection did not get the frame: %v", got)
	}
	if n, _ := h.Counts(); n != 1 {
		t.Fatalf("admitted = %d", n)
	}
}

func TestHostPageReloadGetsRosterAndWaitingHellos(t *testing.T) {
	h, first := NewHub(), &fakeHost{}
	h.HostConnected(first)
	anna, annaPeer := admitted(t, h, first, "anna")
	h.HostClosed(first)
	h.GuestFrame(annaPeer, "lost while no host page is connected")
	waiting := newFakeGuest()
	waitingPeer, _ := h.AddGuest(waiting)
	h.GuestFrame(waitingPeer, "hello ben")

	second := &fakeHost{}
	h.HostConnected(second)
	f := second.take(t, h)
	if len(f) != 2 || f[0].T != "roster" || len(f[0].IDs) != 1 || f[0].IDs[0] != "anna" {
		t.Fatalf("roster: %+v", f)
	}
	if f[1].T != "hello" || f[1].Peer != waitingPeer || f[1].Data != "hello ben" {
		t.Fatalf("waiting hello: %+v", f)
	}
	send(h, second, hostFrame{T: "send", Data: "back"})
	if got := anna.got(); got[len(got)-1] != "back" {
		t.Fatalf("guest did not survive the host page reload: %v", got)
	}
	// A frame from the replaced host page is ignored.
	send(h, first, hostFrame{T: "send", Data: "stale"})
	if got := anna.got(); got[len(got)-1] != "back" {
		t.Fatalf("stale host page was heard: %v", got)
	}
}

func TestSecondHostPageClosesTheFirst(t *testing.T) {
	h, first, second := NewHub(), &fakeHost{}, &fakeHost{}
	h.HostConnected(first)
	h.HostConnected(second)
	deadline := time.Now().Add(2 * time.Second)
	for {
		first.mu.Lock()
		closed := first.closed
		first.mu.Unlock()
		if closed {
			return
		}
		if time.Now().After(deadline) {
			t.Fatal("first host page was not closed")
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestLimits(t *testing.T) {
	h, host := NewHub(), &fakeHost{}
	h.HostConnected(host)
	g := newFakeGuest()
	peer, _ := h.AddGuest(g)
	h.GuestFrame(peer, strings.Repeat("x", maxHelloBytes+1))
	g.waitClosed(t)

	// The limit counts bytes, as the client does.
	umlauts := newFakeGuest()
	peer, _ = h.AddGuest(umlauts)
	h.GuestFrame(peer, strings.Repeat("ü", maxHelloBytes/2+1))
	umlauts.waitClosed(t)

	for i := 0; i < maxPending; i++ {
		if _, ok := h.AddGuest(newFakeGuest()); !ok {
			t.Fatalf("pending guest %d refused", i)
		}
	}
	if _, ok := h.AddGuest(newFakeGuest()); ok || h.HasRoom() {
		t.Fatal("more waiting guests than allowed")
	}

	anna, annaPeer := newFakeGuest(), 0
	h2 := NewHub()
	h2.HostConnected(host)
	host.take(t, h2)
	annaPeer, _ = h2.AddGuest(anna)
	h2.GuestFrame(annaPeer, "hello")
	send(h2, host, hostFrame{T: "admit", Peer: annaPeer, ID: "anna"})
	host.take(t, h2)
	h2.GuestFrame(annaPeer, strings.Repeat("x", maxFrameBytes+1))
	send(h2, host, hostFrame{T: "send", Data: strings.Repeat("x", maxFrameBytes+1)})
	if f := host.take(t, h2); len(f) != 0 {
		t.Fatalf("oversized guest frame forwarded: %d", len(f))
	}
	if got := anna.got(); len(got) != 1 {
		t.Fatalf("oversized host frame forwarded: %d frames", len(got))
	}
}

func TestGuestThatIsNotAdmittedTimesOut(t *testing.T) {
	h := NewHub()
	h.timeout = 30 * time.Millisecond
	g := newFakeGuest()
	peer, _ := h.AddGuest(g)
	h.GuestFrame(peer, "hello")
	g.waitClosed(t)
	if _, pending := h.Counts(); pending != 0 {
		t.Fatalf("pending = %d", pending)
	}
}

func TestGuestPassword(t *testing.T) {
	pwd := "abcdefghijklmnopqrstuv+/"
	cases := map[string]string{
		"wd1/" + pwd:                   pwd,
		pwd:                            "",
		"wd1/short":                    "",
		"wd1/abcdefghijklmnopqrstuv w": "",
		"wd2/" + pwd:                   "",
	}
	for hostName, want := range cases {
		if got := guestPassword(hostName); got != want {
			t.Errorf("guestPassword(%q) = %q, want %q", hostName, got, want)
		}
	}
}
