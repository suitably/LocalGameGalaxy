package main

import "testing"

func TestHelloBeforeOpenIsNotLost(t *testing.T) {
	hub, host := NewHub(), &fakeHost{}
	hub.HostConnected(host)
	seat, conn := &guestSeat{hub: hub}, newFakeGuest()

	if !seat.frame(conn, "hi") || !seat.take(conn) {
		t.Fatal("the guest got no seat")
	}
	frames := host.take(t, hub)
	if len(frames) != 2 || frames[1].T != "hello" || frames[1].Data != "hi" {
		t.Fatalf("host page got %+v", frames)
	}
	if admitted, pending := hub.Counts(); admitted != 0 || pending != 1 {
		t.Fatalf("one guest expected, got %d admitted, %d waiting", admitted, pending)
	}
}

func TestGuestThatLeftTakesNoSeat(t *testing.T) {
	hub := NewHub()
	seat := &guestSeat{hub: hub}
	seat.leave()
	if seat.take(newFakeGuest()) || seat.frame(newFakeGuest(), "hi") {
		t.Fatal("a closed guest took a seat")
	}
	if _, pending := hub.Counts(); pending != 0 {
		t.Fatalf("%d waiting guests", pending)
	}
}
