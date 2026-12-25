package main

import (
	"encoding/json"
	"sync"
	"time"
)

// Limits of the channel protocol (docs/tasks/ROOM-LISTENER.md §3).
const (
	maxHelloBytes  = 2000
	maxFrameBytes  = 65536
	maxGuests      = 64
	maxPending     = 16
	admitTimeout   = 20 * time.Second
	welcomeFrame   = `{"t":"welcome"}`
	hostQueueLimit = 256 // frames waiting for the host page
)

// GuestConn is a guest's data channel as the hub sees it.
type GuestConn interface {
	Send(text string) error
	Close()
}

// HostConn is the host page's socket as the hub sees it. Send may block; only
// the host page's own goroutine calls it (hostLink).
type HostConn interface {
	Send(frame []byte) error
	Close()
}

type guest struct {
	peer    int
	conn    GuestConn
	hello   string // set once the guest sent its first frame
	id      string // set once the host page admitted it
	expires *time.Timer
}

// Hub forwards frames between the guests and the one host page. It knows
// nothing about rooms or games: the host page admits or rejects every guest.
type Hub struct {
	mu       sync.Mutex
	nextPeer int
	guests   map[int]*guest
	byID     map[string]*guest
	host     *hostLink // nil without a host page
	timeout  time.Duration
}

func NewHub() *Hub {
	return &Hub{guests: map[int]*guest{}, byID: map[string]*guest{}, timeout: admitTimeout}
}

type hostFrame struct {
	T    string   `json:"t"`
	Peer int      `json:"peer,omitempty"`
	ID   string   `json:"id,omitempty"`
	IDs  []string `json:"ids,omitempty"`
	From string   `json:"from,omitempty"`
	To   []string `json:"to,omitempty"`
	Data string   `json:"data,omitempty"`
}

func (h *Hub) toHost(f hostFrame) {
	if h.host == nil {
		return
	}
	raw, _ := json.Marshal(f)
	h.host.put(raw)
}

func (h *Hub) pendingCount() int {
	n := 0
	for _, g := range h.guests {
		if g.id == "" {
			n++
		}
	}
	return n
}

// HasRoom reports whether another connection may be started at all.
func (h *Hub) HasRoom() bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.guests) < maxGuests && h.pendingCount() < maxPending
}

// AddGuest registers a guest whose channel is open. ok is false when the
// limits are reached; the caller closes the connection then.
func (h *Hub) AddGuest(conn GuestConn) (peer int, ok bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.guests) >= maxGuests || h.pendingCount() >= maxPending {
		return 0, false
	}
	h.nextPeer++
	g := &guest{peer: h.nextPeer, conn: conn}
	h.guests[g.peer] = g
	g.expires = time.AfterFunc(h.timeout, func() { h.expire(g) })
	return g.peer, true
}

func (h *Hub) expire(g *guest) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.guests[g.peer] == g && g.id == "" {
		h.remove(g)
	}
}

// remove forgets the guest and closes its connection. Caller holds the lock.
func (h *Hub) remove(g *guest) {
	if h.guests[g.peer] != g {
		return
	}
	delete(h.guests, g.peer)
	g.expires.Stop()
	if g.id != "" && h.byID[g.id] == g {
		delete(h.byID, g.id)
		h.toHost(hostFrame{T: "left", ID: g.id})
	}
	go g.conn.Close()
}

// GuestFrame handles a text frame from a guest.
func (h *Hub) GuestFrame(peer int, text string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	g := h.guests[peer]
	if g == nil {
		return
	}
	switch {
	case g.id != "":
		if len(text) <= maxFrameBytes {
			h.toHost(hostFrame{T: "msg", From: g.id, Data: text})
		}
	case g.hello == "":
		if text == "" || len(text) > maxHelloBytes {
			h.remove(g)
			return
		}
		g.hello = text
		h.toHost(hostFrame{T: "hello", Peer: g.peer, Data: text})
	}
	// Frames between the hello and the welcome are dropped.
}

// GuestClosed is called when a guest's connection ended.
func (h *Hub) GuestClosed(peer int) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if g := h.guests[peer]; g != nil {
		h.remove(g)
	}
}

// HostConnected makes conn the host page. An earlier host page is closed.
// The new one gets the roster and every hello that still waits.
func (h *Hub) HostConnected(conn HostConn) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if old := h.host; old != nil {
		close(old.done)
		go old.conn.Close()
	}
	h.host = newHostLink(conn)
	h.sendRoster()
	go h.host.write(h)
}

// sendRoster tells the host page who is admitted and who waits. Caller holds
// the lock.
func (h *Hub) sendRoster() {
	ids := []string{}
	for id := range h.byID {
		ids = append(ids, id)
	}
	raw, _ := json.Marshal(struct {
		T   string   `json:"t"`
		IDs []string `json:"ids"`
	}{"roster", ids})
	h.host.put(raw)
	for _, g := range h.guests {
		if g.id == "" && g.hello != "" {
			h.toHost(hostFrame{T: "hello", Peer: g.peer, Data: g.hello})
		}
	}
}

// catchUp brings a host page that missed frames up to date, as after a
// reconnect: "left" and "hello" frames may be among the dropped ones.
func (h *Hub) catchUp(l *hostLink) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.host == l && l.behind {
		l.behind = false
		h.sendRoster()
	}
}

// HostClosed is called when a host page's socket ended.
func (h *Hub) HostClosed(conn HostConn) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.host != nil && h.host.conn == conn {
		close(h.host.done)
		h.host = nil
	}
}

// HostFrame handles a JSON frame from the host page.
func (h *Hub) HostFrame(conn HostConn, raw []byte) {
	var f hostFrame
	if json.Unmarshal(raw, &f) != nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.host == nil || h.host.conn != conn {
		return
	}
	switch f.T {
	case "admit":
		g := h.guests[f.Peer]
		if g == nil || g.id != "" || g.hello == "" || f.ID == "" {
			return
		}
		if old := h.byID[f.ID]; old != nil {
			// The same device connected again (reload): the old channel goes
			// without a "left", the id stays in the roster.
			delete(h.byID, f.ID)
			old.id = ""
			h.remove(old)
		}
		g.id = f.ID
		g.expires.Stop()
		h.byID[f.ID] = g
		if g.conn.Send(welcomeFrame) != nil {
			h.remove(g)
		}
	case "drop":
		if g := h.guests[f.Peer]; g != nil && g.id == "" {
			h.remove(g)
		}
	case "send":
		if len(f.Data) > maxFrameBytes {
			return
		}
		if f.To == nil {
			for _, g := range h.byID {
				_ = g.conn.Send(f.Data)
			}
			return
		}
		for _, id := range f.To {
			if g := h.byID[id]; g != nil {
				_ = g.conn.Send(f.Data)
			}
		}
	}
}

// Counts returns admitted and waiting guests (for /health).
func (h *Hub) Counts() (admitted, pending int) {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.byID), h.pendingCount()
}
