package main

import "sync"

// guestSeat is one guest's place in the hub. pion runs OnOpen in a goroutine
// of its own and reads messages at the same time, so the guest's hello can
// arrive first: whichever comes first takes the seat.
type guestSeat struct {
	hub  *Hub
	mu   sync.Mutex
	peer int // 0 before the seat is taken
	left bool
}

// take registers the guest once; false if the hub is full or the guest left.
func (s *guestSeat) take(conn GuestConn) bool {
	_, ok := s.number(conn)
	return ok
}

func (s *guestSeat) number(conn GuestConn) (peer int, ok bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.left {
		return 0, false
	}
	if s.peer == 0 {
		if s.peer, ok = s.hub.AddGuest(conn); !ok {
			return 0, false
		}
	}
	return s.peer, true
}

// frame passes a text frame on, also one that arrives before OnOpen ran.
func (s *guestSeat) frame(conn GuestConn, text string) bool {
	peer, ok := s.number(conn)
	if ok {
		s.hub.GuestFrame(peer, text)
	}
	return ok
}

func (s *guestSeat) taken() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.peer != 0
}

// leave gives the seat back; a late OnOpen or frame cannot take it again.
func (s *guestSeat) leave() {
	s.mu.Lock()
	peer := s.peer
	s.left = true
	s.mu.Unlock()
	if peer != 0 {
		s.hub.GuestClosed(peer)
	}
}
