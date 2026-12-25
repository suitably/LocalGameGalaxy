package main

import (
	"fmt"
	"net/netip"
	"testing"
	"time"

	"github.com/pion/stun/v4"
)

func stunPacket(t *testing.T, setters ...stun.Setter) []byte {
	t.Helper()
	m, err := stun.Build(append([]stun.Setter{stun.TransactionID}, setters...)...)
	if err != nil {
		t.Fatal(err)
	}
	return m.Raw
}

func TestStunNames(t *testing.T) {
	request := func(user string) []byte {
		return stunPacket(t, stun.BindingRequest, stun.NewUsername(user))
	}
	truncated := request("a:b")
	cases := map[string]struct {
		packet      []byte
		host, guest string
		ok          bool
	}{
		"valid":                 {packet: request("a:b"), host: "a", guest: "b", ok: true},
		"second colon":          {packet: request("a:b:c"), host: "a", guest: "b:c", ok: true},
		"no colon":              {packet: request("ab")},
		"no guest name":         {packet: request("a:")},
		"space in guest name":   {packet: request("a:b c")},
		"CR LF in guest name":   {packet: request("a:b\r\n")},
		"LF in guest name":      {packet: request("a:b\na=x")},
		"no user name":          {packet: stunPacket(t, stun.BindingRequest)},
		"binding response":      {packet: stunPacket(t, stun.BindingSuccess, stun.NewUsername("a:b"))},
		"truncated":             {packet: truncated[:len(truncated)-4]},
		"not STUN":              {packet: []byte("just some bytes, longer than a STUN header")},
		"shorter than a header": {packet: []byte{0, 1}},
		"empty":                 {packet: []byte{}},
	}
	for name, c := range cases {
		host, guest, ok := stunNames(c.packet)
		if ok != c.ok || ok && (host != c.host || guest != c.guest) {
			t.Errorf("%s: got %q %q %v", name, host, guest, ok)
		}
	}
}

func testAcceptor() *Acceptor {
	return &Acceptor{hub: NewHub(), started: map[string]*slot{}, denied: map[string]time.Time{}}
}

// source is a different address for every i.
func source(i int) netip.Addr { return netip.AddrFrom4([4]byte{10, 0, 0, byte(i)}) }

func TestClaimOncePerHostName(t *testing.T) {
	a := testAcceptor()
	if !a.claim("anna", source(1)) {
		t.Fatal("first packet refused")
	}
	if a.claim("anna", source(1)) {
		t.Fatal("second connection for the same host name")
	}
}

func TestReleasedHostNameIsDeniedForAWhile(t *testing.T) {
	a := testAcceptor()
	a.claim("anna", source(1))
	a.release("anna")
	if a.claim("anna", source(1)) {
		t.Fatal("a closed guest's packets were accepted")
	}
	if left := time.Until(a.denied["anna"]); left <= denyFor-5*time.Second || left > denyFor {
		t.Fatalf("denied for %v", left)
	}
	a.denied["anna"] = time.Now().Add(-time.Millisecond)
	if !a.claim("anna", source(1)) {
		t.Fatal("still denied after the time passed")
	}
	if len(a.denied) != 0 {
		t.Fatalf("expired entries stay: %v", a.denied)
	}
	a.release("nobody")
	if len(a.denied) != 0 {
		t.Fatal("an unknown host name was denied")
	}
}

func TestHalfOpenConnectionsLeaveRoomForGuests(t *testing.T) {
	a := testAcceptor()
	// A running room: these no longer count as half open.
	for i := range maxHalfOpen {
		name := fmt.Sprint("guest", i)
		if !a.claim(name, source(i)) {
			t.Fatalf("%s refused", name)
		}
		a.opened(name)
	}
	for i := range maxHalfOpen {
		if !a.claim(fmt.Sprint("stranger", i), source(100+i)) {
			t.Fatalf("half-open connection %d refused", i)
		}
	}
	if a.claim("ben", source(200)) {
		t.Fatal("more half-open connections than allowed")
	}
	// A refused guest is not denied: it gets the next free slot.
	a.release("stranger0")
	if !a.claim("ben", source(200)) {
		t.Fatal("refused although a slot is free")
	}
}

func TestOneSourceCannotTakeAllHalfOpenSlots(t *testing.T) {
	a := testAcceptor()
	taken := 0
	for i := range maxGuests {
		if a.claim(fmt.Sprint("stranger", i), source(1)) {
			taken++
		}
	}
	if taken != maxHalfOpenPerSource {
		t.Fatalf("one source got %d slots", taken)
	}
	if a.claim("mapped", netip.MustParseAddr("::ffff:10.0.0.1")) {
		t.Fatal("the same source in IPv6 notation got a slot")
	}
	if !a.claim("anna", source(2)) {
		t.Fatal("another guest was refused")
	}
}

func TestClaimStopsAtTheLimits(t *testing.T) {
	a := testAcceptor()
	for i := range maxGuests {
		name := fmt.Sprint("guest", i)
		if !a.claim(name, source(i)) {
			t.Fatalf("%s refused", name)
		}
		a.opened(name)
	}
	if a.claim("one more", source(200)) {
		t.Fatal("more connections than allowed")
	}

	a = testAcceptor()
	for range maxPending {
		a.hub.AddGuest(newFakeGuest())
	}
	if a.claim("anna", source(1)) {
		t.Fatal("accepted although the hub has no room")
	}
}
