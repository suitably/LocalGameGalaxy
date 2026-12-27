package main

import "time"

// hostWriteTimeout ends a host page's socket that takes no data for this long.
const hostWriteTimeout = 5 * time.Second

// hostLink is the host page with its outgoing frames. The hub only puts frames
// into the queue; a goroutine of its own writes them, so a host page that does
// not read never holds up the hub, the guests or the UDP port.
type hostLink struct {
	conn  HostConn
	queue chan []byte
	done  chan struct{} // closed when the hub let go of this host page
	// behind: the queue was full and frames were dropped. The host page gets the
	// roster again once it has read the rest. Guarded by the hub's lock.
	behind bool
}

func newHostLink(conn HostConn) *hostLink {
	return &hostLink{conn: conn, queue: make(chan []byte, hostQueueLimit), done: make(chan struct{})}
}

// put queues a frame without waiting. Caller holds the hub's lock.
func (l *hostLink) put(frame []byte) {
	if l.behind {
		return
	}
	select {
	case l.queue <- frame:
	default:
		l.behind = true
	}
}

// write sends the queued frames until the hub lets go of the host page or a
// write fails.
func (l *hostLink) write(h *Hub) {
	for {
		select {
		case <-l.done:
			return
		case frame := <-l.queue:
			if l.conn.Send(frame) != nil {
				h.HostClosed(l.conn)
				l.conn.Close()
				return
			}
			if len(l.queue) == 0 {
				h.catchUp(l)
			}
		}
	}
}
