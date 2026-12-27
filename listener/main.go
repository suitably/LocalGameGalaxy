// nexumia-listener is the room listener of ADR-0014 path A: a WebRTC
// endpoint on one fixed UDP port that a guest's browser reaches with the
// data from one QR code, and a loopback WebSocket for the host page.
// Design and protocol: docs/tasks/ROOM-LISTENER.md.
package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"github.com/wlynxg/anet"
)

type readyLine struct {
	Ready     bool   `json:"ready"`
	UDP       int    `json:"udp"`
	Control   int    `json:"control,omitempty"` // not with --stdio
	CertHash  string `json:"certHash"`
	HostToken string `json:"hostToken,omitempty"` // not with --stdio
}

type socketConn struct {
	ws *websocket.Conn
	mu sync.Mutex
}

func (s *socketConn) Send(frame []byte) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_ = s.ws.SetWriteDeadline(time.Now().Add(hostWriteTimeout))
	return s.ws.WriteMessage(websocket.TextMessage, frame)
}

func (s *socketConn) Close() { _ = s.ws.Close() }

// controlHandler serves the host page's socket and a health check. Only the
// token protects it: the port listens on loopback, but every local program
// and every web page can reach loopback.
func controlHandler(hub *Hub, token string) http.Handler {
	upgrader := websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, _ *http.Request) {
		admitted, pending := hub.Counts()
		w.Header().Set("content-type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]int{"guests": admitted, "pending": pending})
	})
	mux.HandleFunc("/host", func(w http.ResponseWriter, r *http.Request) {
		if subtle.ConstantTimeCompare([]byte(r.URL.Query().Get("token")), []byte(token)) != 1 {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		ws, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		ws.SetReadLimit(maxFrameBytes * 8) // JSON escaping can grow a frame
		conn := &socketConn{ws: ws}
		hub.HostConnected(conn)
		defer hub.HostClosed(conn)
		defer ws.Close()
		for {
			kind, raw, err := ws.ReadMessage()
			if err != nil {
				return
			}
			if kind == websocket.TextMessage {
				hub.HostFrame(conn, raw)
			}
		}
	})
	return mux
}

func randomToken() string {
	raw := make([]byte, 24)
	if _, err := rand.Read(raw); err != nil {
		log.Fatal(err)
	}
	return hex.EncodeToString(raw)
}

// setAndroidSDK tells the network library which Android runs. From Android 11
// (API 30) an app may not list interfaces the way Go does; the library has
// another way, but a build without cgo cannot find out the version itself and
// would find no address to answer guests from. 0: not Android.
func setAndroidSDK(sdk int) {
	switch {
	case sdk >= 30:
		anet.SetAndroidVersion(11)
	case sdk > 0:
		anet.SetAndroidVersion(10)
	}
}

func main() {
	udpPort := flag.Int("udp", 47800, "UDP port for all guests (0 picks a free one)")
	controlPort := flag.Int("control", 0, "loopback TCP port for the host page (0 picks a free one)")
	dataDir := flag.String("data", ".", "directory for the certificate")
	exitOnStdinClose := flag.Bool("exit-on-stdin-close", false, "exit when stdin closes (set by the server that starts the listener)")
	stdio := flag.Bool("stdio", false, "host page frames as lines on stdin and stdout instead of a loopback port; exits when stdin closes")
	androidSDK := flag.Int("android-sdk", 0, "API level of the Android device this runs on (set by the Android app)")
	flag.Parse()
	log.SetOutput(os.Stderr)
	setAndroidSDK(*androidSDK)

	cert, certHash, err := loadCertificate(*dataDir)
	if err != nil {
		log.Fatalf("certificate: %v", err)
	}
	hub := NewHub()
	acceptor, err := NewAcceptor(hub, cert, *udpPort)
	if err != nil {
		log.Fatalf("udp port %d: %v", *udpPort, err)
	}
	if *stdio {
		ready, _ := json.Marshal(readyLine{Ready: true, UDP: acceptor.Port(), CertHash: certHash})
		fmt.Println(string(ready))
		if err := serveStdio(hub, os.Stdin, os.Stdout); err != nil {
			log.Fatalf("stdin: %v", err)
		}
		return
	}
	control, err := net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", *controlPort))
	if err != nil {
		log.Fatalf("control port %d: %v", *controlPort, err)
	}
	token := randomToken()
	ready, _ := json.Marshal(readyLine{
		Ready: true, UDP: acceptor.Port(), Control: control.Addr().(*net.TCPAddr).Port,
		CertHash: certHash, HostToken: token,
	})
	fmt.Println(string(ready))

	if *exitOnStdinClose {
		go func() {
			_, _ = io.Copy(io.Discard, os.Stdin)
			os.Exit(0)
		}()
	}
	log.Fatal(http.Serve(control, controlHandler(hub, token)))
}
