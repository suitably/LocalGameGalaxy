package main

import (
	"errors"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// stuckHost is a host page that does not read: Send waits until release is closed.
type stuckHost struct {
	fakeHost
	sending chan struct{}
	release chan struct{}
}

func newStuckHost(t *testing.T) *stuckHost {
	h := &stuckHost{sending: make(chan struct{}, 1), release: make(chan struct{})}
	t.Cleanup(func() {
		select {
		case <-h.release:
		default:
			close(h.release)
		}
	})
	return h
}

func (h *stuckHost) Send(raw []byte) error {
	select {
	case h.sending <- struct{}{}:
	default:
	}
	<-h.release
	return h.fakeHost.Send(raw)
}

// within fails when the hub does not answer in time.
func within(t *testing.T, what string, run func()) {
	t.Helper()
	done := make(chan struct{})
	go func() { defer close(done); run() }()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatalf("%s waits for the host page", what)
	}
}

func TestStuckHostPageDoesNotBlockTheHub(t *testing.T) {
	h, host := NewHub(), newStuckHost(t)
	within(t, "HostConnected", func() { h.HostConnected(host) })
	<-host.sending // the roster write hangs
	anna, peer := newFakeGuest(), 0
	within(t, "a guest", func() {
		peer, _ = h.AddGuest(anna)
		h.GuestFrame(peer, "hello")
		send(h, host, hostFrame{T: "admit", Peer: peer, ID: "anna"})
		for i := 0; i < 2*hostQueueLimit; i++ {
			h.GuestFrame(peer, "pitch")
		}
	})
	within(t, "HasRoom", func() {
		if !h.HasRoom() {
			t.Error("no room")
		}
	})
	second := &fakeHost{}
	within(t, "a reloaded host page", func() { h.HostConnected(second) })
	if f := second.take(t, h); len(f) != 1 || f[0].T != "roster" || len(f[0].IDs) != 1 {
		t.Fatalf("new host page: %+v", f)
	}
}

func TestHostPageThatFellBehindGetsTheRosterAgain(t *testing.T) {
	h, host := NewHub(), newStuckHost(t)
	h.HostConnected(host)
	<-host.sending
	peers := map[string]int{}
	for _, id := range []string{"anna", "ben"} {
		peers[id], _ = h.AddGuest(newFakeGuest())
		h.GuestFrame(peers[id], "hello "+id)
		send(h, host, hostFrame{T: "admit", Peer: peers[id], ID: id})
	}
	for i := 0; i < 2*hostQueueLimit; i++ {
		h.GuestFrame(peers["anna"], "pitch")
	}
	h.GuestClosed(peers["ben"]) // this "left" and the next hello are dropped
	waiting, _ := h.AddGuest(newFakeGuest())
	h.GuestFrame(waiting, "hello carl")
	close(host.release)

	deadline := time.Now().Add(5 * time.Second)
	for {
		h.mu.Lock()
		behind := h.host.behind
		h.mu.Unlock()
		if !behind {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("host page was not brought up to date")
		}
		time.Sleep(time.Millisecond)
	}
	f := host.take(t, h)
	// The first roster, the full queue, then the roster and the waiting hello.
	if len(f) != 1+hostQueueLimit+2 {
		t.Fatalf("%d frames", len(f))
	}
	roster, hello := f[len(f)-2], f[len(f)-1]
	if roster.T != "roster" || len(roster.IDs) != 1 || roster.IDs[0] != "anna" {
		t.Fatalf("roster: %+v", roster)
	}
	if hello.T != "hello" || hello.Peer != waiting || hello.Data != "hello carl" {
		t.Fatalf("hello: %+v", hello)
	}
}

type brokenHost struct{ fakeHost }

func (h *brokenHost) Send([]byte) error { return errors.New("write timeout") }

func TestHostPageIsLetGoWhenAWriteFails(t *testing.T) {
	h, host := NewHub(), &brokenHost{}
	h.HostConnected(host)
	deadline := time.Now().Add(2 * time.Second)
	for {
		h.mu.Lock()
		gone := h.host == nil
		h.mu.Unlock()
		host.mu.Lock()
		closed := host.closed
		host.mu.Unlock()
		if gone && closed {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("gone: %v, closed: %v", gone, closed)
		}
		time.Sleep(time.Millisecond)
	}
}

// A real socket whose page reads nothing: the write deadline ends it.
func TestUnreadHostSocketIsClosed(t *testing.T) {
	hub := NewHub()
	control := httptest.NewServer(controlHandler(hub, "secret"))
	t.Cleanup(control.Close)
	ws, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(control.URL, "http")+"/host?token=secret", nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ws.Close() })
	if _, _, err := ws.ReadMessage(); err != nil { // the roster; nothing is read after it
		t.Fatal(err)
	}
	peer, _ := hub.AddGuest(newFakeGuest())
	hub.GuestFrame(peer, "hello")
	_ = ws.WriteJSON(hostFrame{T: "admit", Peer: peer, ID: "anna"})
	big := strings.Repeat("x", maxFrameBytes)
	deadline := time.Now().Add(hostWriteTimeout + 10*time.Second)
	for {
		hub.GuestFrame(peer, big)
		hub.mu.Lock()
		gone := hub.host == nil
		hub.mu.Unlock()
		if gone {
			return
		}
		if time.Now().After(deadline) {
			t.Fatal("the unread socket is still the host page")
		}
		time.Sleep(time.Millisecond)
	}
}
