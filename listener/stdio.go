package main

import (
	"bufio"
	"encoding/json"
	"io"
	"sync"
	"sync/atomic"
)

// connectFrame is the one frame that exists only over stdio: a host page
// (re)connected. Over the WebSocket the new socket itself says so.
const connectFrame = "connect"

type lineConn struct {
	mu     *sync.Mutex // shared by all host pages: they write to the same stream
	out    io.Writer
	closed atomic.Bool
}

func (l *lineConn) Send(frame []byte) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.closed.Load() {
		return io.ErrClosedPipe
	}
	_, err := l.out.Write(append(frame, '\n')) // JSON has no raw line breaks
	return err
}

// Close keeps later frames of this host page off the shared stream. It does not
// wait for a write in progress.
func (l *lineConn) Close() { l.closed.Store(true) }

// serveStdio serves the host page's frames as lines, for a parent process that
// carries them itself (the Android app): no port, so no token either. It
// returns when the input ends, with nil at a regular end.
func serveStdio(hub *Hub, in io.Reader, out io.Writer) error {
	lines := bufio.NewScanner(in)
	lines.Buffer(make([]byte, 0, 64*1024), maxFrameBytes*8) // as the socket's read limit
	mu := &sync.Mutex{}
	var host *lineConn
	for lines.Scan() {
		var f struct {
			T string `json:"t"`
		}
		if json.Unmarshal(lines.Bytes(), &f) != nil {
			continue
		}
		if f.T == connectFrame {
			if host != nil {
				host.Close() // before the new page's roster can be written
			}
			host = &lineConn{mu: mu, out: out}
			hub.HostConnected(host)
		} else if host != nil {
			hub.HostFrame(host, lines.Bytes())
		}
	}
	return lines.Err()
}
