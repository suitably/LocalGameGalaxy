package main

import (
	"bufio"
	"encoding/json"
	"io"
	"strings"
	"sync"
	"testing"
	"time"
)

type stdioHost struct {
	in    *io.PipeWriter
	lines chan string
	ended chan error
}

func startStdio(t *testing.T, hub *Hub) *stdioHost {
	t.Helper()
	inR, inW := io.Pipe()
	outR, outW := io.Pipe()
	h := &stdioHost{in: inW, lines: make(chan string, 16), ended: make(chan error, 1)}
	go func() { h.ended <- serveStdio(hub, inR, outW) }()
	go func() {
		s := bufio.NewScanner(outR)
		s.Buffer(nil, maxFrameBytes*8)
		for s.Scan() {
			h.lines <- s.Text()
		}
	}()
	t.Cleanup(func() { _ = inW.Close(); _ = outW.Close() })
	return h
}

func (h *stdioHost) write(t *testing.T, line string) {
	t.Helper()
	if _, err := io.WriteString(h.in, line+"\n"); err != nil {
		t.Fatal(err)
	}
}

func (h *stdioHost) next(t *testing.T) hostFrame {
	t.Helper()
	select {
	case line := <-h.lines:
		var f hostFrame
		if err := json.Unmarshal([]byte(line), &f); err != nil {
			t.Fatalf("not a frame: %q", line)
		}
		return f
	case <-time.After(10 * time.Second):
		t.Fatal("host page received nothing")
		return hostFrame{}
	}
}

func TestStdioHostAdmitsAGuestAndExchangesFrames(t *testing.T) {
	cert, certHash, err := loadCertificate(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	hub := NewHub()
	acceptor, err := NewAcceptor(hub, cert, 0)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(acceptor.Close)
	host := startStdio(t, hub)
	host.write(t, `{"t":"connect"}`)
	if f := host.next(t); f.T != "roster" || len(f.IDs) != 0 {
		t.Fatalf("first frame: %+v", f)
	}

	anna := dialGuest(t, acceptor.Port(), certHash)
	anna.waitOpen(t)
	_ = anna.dc.SendText("hello\nwith a line break")
	hello := host.next(t)
	if hello.T != "hello" || hello.Data != "hello\nwith a line break" {
		t.Fatalf("hello: %+v", hello)
	}
	host.write(t, `{"t":"admit","peer":1,"id":"anna"}`)
	if f := anna.next(t); f != welcomeFrame {
		t.Fatalf("welcome: %q", f)
	}
	big := strings.Repeat("x", maxFrameBytes)
	host.write(t, `{"t":"send","data":"`+big+`"}`)
	if f := anna.next(t); f != big {
		t.Fatalf("large frame: %d characters", len(f))
	}

	// The page reloads: same process, new connection.
	host.write(t, `{"t":"connect"}`)
	if f := host.next(t); f.T != "roster" || len(f.IDs) != 1 || f.IDs[0] != "anna" {
		t.Fatalf("roster after a reload: %+v", f)
	}
}

func TestStdioIgnoresGarbageAndFramesBeforeConnect(t *testing.T) {
	hub := NewHub()
	guest := newFakeGuest()
	peer, _ := hub.AddGuest(guest)
	hub.GuestFrame(peer, "hi")
	host := startStdio(t, hub)
	host.write(t, `{"t":"drop","peer":1}`)
	host.write(t, `not json`)
	host.write(t, `{"t":"connect"}`)
	if f := host.next(t); f.T != "roster" {
		t.Fatalf("first frame: %+v", f)
	}
	if f := host.next(t); f.T != "hello" || f.Peer != peer {
		t.Fatalf("waiting hello: %+v", f)
	}
}

func TestStdioEndsWithItsInput(t *testing.T) {
	host := startStdio(t, NewHub())
	_ = host.in.Close()
	select {
	case err := <-host.ended:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("still running")
	}
}

func TestReplacedStdioHostWritesNothing(t *testing.T) {
	var out strings.Builder
	old := &lineConn{mu: &sync.Mutex{}, out: &out}
	old.Close()
	if old.Send([]byte("stale")) == nil || out.Len() != 0 {
		t.Fatalf("written: %q", out.String())
	}
}
