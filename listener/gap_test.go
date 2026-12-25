package main

import (
	"net"
	"sync/atomic"
	"testing"
	"time"
)

// lossyPath forwards UDP between one guest and the listener and drops
// everything while paused, like a gap in the Wi-Fi.
func lossyPath(t *testing.T, listenerPort int) (port int, paused *atomic.Bool) {
	t.Helper()
	loopback := net.IPv4(127, 0, 0, 1)
	guestSide, err := net.ListenUDP("udp4", &net.UDPAddr{IP: loopback})
	if err != nil {
		t.Fatal(err)
	}
	listenerSide, err := net.DialUDP("udp4", nil, &net.UDPAddr{IP: loopback, Port: listenerPort})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = guestSide.Close(); _ = listenerSide.Close() })
	paused = &atomic.Bool{}
	var guest atomic.Pointer[net.UDPAddr]
	go func() {
		buf := make([]byte, 65536)
		for {
			n, from, err := guestSide.ReadFromUDP(buf)
			if err != nil {
				return
			}
			guest.Store(from)
			if !paused.Load() {
				_, _ = listenerSide.Write(buf[:n])
			}
		}
	}()
	go func() {
		buf := make([]byte, 65536)
		for {
			n, err := listenerSide.Read(buf)
			if err != nil {
				return
			}
			if to := guest.Load(); to != nil && !paused.Load() {
				_, _ = guestSide.WriteToUDP(buf[:n], to)
			}
		}
	}()
	return guestSide.LocalAddr().(*net.UDPAddr).Port, paused
}

// pion reports "disconnected" after 10 s of silence (checked every 2 s) on an
// ICE-lite side like the listener; the guest must survive it.
func TestGuestSurvivesAShortGap(t *testing.T) {
	t.Parallel()
	port, certHash, hostURL := startListener(t)
	host := dialHost(t, hostURL+"secret")
	host.next(t)
	path, paused := lossyPath(t, port)
	anna := dialGuest(t, path, certHash)
	anna.waitOpen(t)
	_ = anna.dc.SendText("hello")
	host.send(t, hostFrame{T: "admit", Peer: host.next(t).Peer, ID: "anna"})
	if f := anna.next(t); f != welcomeFrame {
		t.Fatalf("welcome: %q", f)
	}

	paused.Store(true)
	time.Sleep(13 * time.Second)
	paused.Store(false)

	_ = anna.dc.SendText("still here")
	if f := host.next(t); f.T != "msg" || f.Data != "still here" {
		t.Fatalf("after the gap: %+v", f)
	}
	host.send(t, hostFrame{T: "send", Data: "state"})
	if f := anna.next(t); f != "state" {
		t.Fatalf("after the gap: %q", f)
	}
}
