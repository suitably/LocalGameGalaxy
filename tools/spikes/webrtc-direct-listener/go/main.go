// Spike for ADR-0014 path A (not product code): the same listener as
// ../node/listener.mjs, built on pion/webrtc. See ../README.md.
//
//	go run . [-udp 47800] [-http 47802] [-key roomkey] [-host 192.168.1.20] [-web ../web]
//
// Differences to the Node variant: the listener is ICE-lite, and the first
// STUN packet of a guest is parsed here (pion only hands over the raw packet).
package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"flag"
	"fmt"
	"log"
	"math/big"
	"net"
	"net/http"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"github.com/pion/ice/v4"
	"github.com/pion/stun/v4"
	"github.com/pion/webrtc/v4"
)

type peer struct {
	pc     *webrtc.PeerConnection
	dc     *webrtc.DataChannel
	id     string
	authed bool
}

var (
	udpPort  = flag.Int("udp", 47800, "fixed UDP port for all guests")
	httpPort = flag.Int("http", 47802, "stand-in for the hosted page and the host page socket")
	roomKey  = flag.String("key", "spike-room-key", "room key the guest must send first")
	hostAddr = flag.String("host", "", "LAN address to put into the join data")
	webDir   = flag.String("web", "../web", "directory with guest.html and host.html")

	mu        sync.Mutex
	peers     = map[string]*peer{} // host ICE user name -> peer
	hostSock  *websocket.Conn
	lastState json.RawMessage
)

func lanAddress() string {
	addrs, _ := net.InterfaceAddrs()
	for _, a := range addrs {
		if n, ok := a.(*net.IPNet); ok && !n.IP.IsLoopback() && n.IP.To4() != nil {
			return n.IP.String()
		}
	}
	return "127.0.0.1"
}

// loadCertificate creates the certificate once and reuses it afterwards.
func loadCertificate() (webrtc.Certificate, [32]byte) {
	const file = "cert.pem"
	if raw, err := os.ReadFile(file); err == nil {
		cert, err := webrtc.CertificateFromPEM(string(raw))
		must(err)
		block, _ := pem.Decode(raw)
		return *cert, sha256.Sum256(block.Bytes)
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	must(err)
	tpl := &x509.Certificate{
		SerialNumber: big.NewInt(time.Now().UnixNano()), Subject: pkix.Name{CommonName: "nexumia-host"},
		NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().AddDate(10, 0, 0),
	}
	der, err := x509.CreateCertificate(rand.Reader, tpl, tpl, &key.PublicKey, key)
	must(err)
	parsed, err := x509.ParseCertificate(der)
	must(err)
	cert := webrtc.CertificateFromX509(key, parsed)
	pemText, err := cert.PEM()
	must(err)
	must(os.WriteFile(file, []byte(pemText), 0o600))
	return cert, sha256.Sum256(der)
}

func must(err error) {
	if err != nil {
		log.Fatal(err)
	}
}

func toHost(msg map[string]any) {
	if hostSock != nil {
		_ = hostSock.WriteJSON(msg)
	}
}

func roster() []string {
	ids := []string{}
	for _, p := range peers {
		if p.authed {
			ids = append(ids, p.id)
		}
	}
	return ids
}

func drop(name string, p *peer) {
	mu.Lock()
	defer mu.Unlock()
	if peers[name] != p {
		return
	}
	delete(peers, name)
	if p.authed {
		toHost(map[string]any{"t": "left", "id": p.id, "roster": roster()})
	}
	go p.pc.Close()
}

// accept builds the peer connection for a guest known only from its first
// STUN packet: USERNAME = "<host name>:<guest name>".
func accept(mux ice.UDPMux, cert webrtc.Certificate, hostName, guestName string, from netip.AddrPort) {
	guestPwd := ""
	switch {
	case strings.HasPrefix(hostName, "wd1/"): // v2: offer untouched
		guestPwd = strings.TrimPrefix(hostName, "wd1/")
	case hostName == guestName: // v1: guest rewrote its credentials
		guestPwd = guestName
	}
	if len(guestPwd) < 22 {
		return
	}
	se := webrtc.SettingEngine{}
	se.SetICEUDPMux(mux)
	se.SetLite(true)
	se.SetICECredentials(hostName, hostName)
	se.DisableCertificateFingerprintVerification(true)
	se.SetNetworkTypes([]webrtc.NetworkType{webrtc.NetworkTypeUDP4})
	must(se.SetAnsweringDTLSRole(webrtc.DTLSRoleServer))
	pc, err := webrtc.NewAPI(webrtc.WithSettingEngine(se)).NewPeerConnection(webrtc.Configuration{Certificates: []webrtc.Certificate{cert}})
	if err != nil {
		return
	}
	p := &peer{pc: pc}
	mu.Lock()
	if _, known := peers[hostName]; known {
		mu.Unlock()
		_ = pc.Close()
		return
	}
	peers[hostName] = p
	mu.Unlock()

	tag := guestName
	pc.OnConnectionStateChange(func(s webrtc.PeerConnectionState) {
		log.Printf("[%s] %s", tag, s)
		if s == webrtc.PeerConnectionStateFailed || s == webrtc.PeerConnectionStateClosed || s == webrtc.PeerConnectionStateDisconnected {
			drop(hostName, p)
		}
	})
	pc.OnDataChannel(func(dc *webrtc.DataChannel) {
		p.dc = dc
		dc.OnClose(func() { drop(hostName, p) })
		dc.OnMessage(func(m webrtc.DataChannelMessage) {
			var msg map[string]any
			if json.Unmarshal(m.Data, &msg) != nil {
				return
			}
			mu.Lock()
			if !p.authed {
				if msg["t"] != "hello" || msg["key"] != *roomKey {
					mu.Unlock()
					drop(hostName, p)
					return
				}
				p.authed, p.id = true, fmt.Sprint(msg["id"])
				welcome, _ := json.Marshal(map[string]any{"t": "welcome", "state": lastState, "hostOnline": hostSock != nil})
				_ = dc.SendText(string(welcome))
				toHost(map[string]any{"t": "joined", "id": p.id, "roster": roster()})
			} else {
				toHost(map[string]any{"t": "msg", "from": p.id, "data": msg})
			}
			mu.Unlock()
		})
	})
	ip := from.Addr().Unmap().String()
	offer := strings.Join([]string{
		"v=0", "o=- 0 0 IN IP4 " + ip, "s=-", "t=0 0",
		fmt.Sprintf("m=application %d UDP/DTLS/SCTP webrtc-datachannel", from.Port()), "c=IN IP4 " + ip,
		"a=mid:0", "a=ice-ufrag:" + guestName, "a=ice-pwd:" + guestPwd,
		"a=fingerprint:sha-256 " + strings.TrimSuffix(strings.Repeat("00:", 32), ":"),
		"a=setup:active", "a=sctp-port:5000", "a=max-message-size:262144",
		fmt.Sprintf("a=candidate:1 1 UDP 2130706431 %s %d typ host", ip, from.Port()), "",
	}, "\r\n")
	if err := pc.SetRemoteDescription(webrtc.SessionDescription{Type: webrtc.SDPTypeOffer, SDP: offer}); err != nil {
		log.Printf("offer rejected: %v", err)
		drop(hostName, p)
		return
	}
	answer, err := pc.CreateAnswer(nil)
	if err == nil {
		err = pc.SetLocalDescription(answer)
	}
	if err != nil {
		log.Printf("answer failed: %v", err)
		drop(hostName, p)
		return
	}
	time.AfterFunc(15*time.Second, func() {
		if !p.authed {
			drop(hostName, p)
		}
	})
}

func main() {
	flag.Parse()
	if *hostAddr == "" {
		*hostAddr = lanAddress()
	}
	cert, sum := loadCertificate()
	fragment := fmt.Sprintf("wd=%s:%d:%s", *hostAddr, *udpPort, base64.RawURLEncoding.EncodeToString(sum[:]))

	conn, err := net.ListenUDP("udp4", &net.UDPAddr{Port: *udpPort})
	must(err)
	var mux *ice.UDPMuxDefault
	mux = ice.NewUDPMuxDefault(ice.UDPMuxParams{
		UDPConn: conn,
		// Called for packets of unknown guests. Must not block; data is reused.
		OnUnhandledPacket: func(data []byte, addr netip.AddrPort) {
			if !stun.IsMessage(data) {
				return
			}
			m := &stun.Message{Raw: append([]byte{}, data...)}
			if m.Decode() != nil || m.Type != stun.BindingRequest {
				return
			}
			var user stun.Username
			if user.GetFrom(m) != nil {
				return
			}
			hostName, guestName, ok := strings.Cut(user.String(), ":")
			if ok {
				go accept(mux, cert, hostName, guestName, addr)
			}
		},
	})

	http.HandleFunc("/join.json", func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]string{"fragment": fragment, "key": *roomKey})
	})
	for _, page := range []string{"guest.html", "host.html"} {
		http.HandleFunc("/"+page, func(w http.ResponseWriter, r *http.Request) {
			http.ServeFile(w, r, filepath.Join(*webDir, page))
		})
	}
	upgrader := websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}
	http.HandleFunc("/host", func(w http.ResponseWriter, r *http.Request) {
		ws, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		mu.Lock()
		hostSock = ws
		toHost(map[string]any{"t": "roster", "roster": roster()})
		mu.Unlock()
		for {
			var msg struct {
				To    string          `json:"to"`
				State bool            `json:"state"`
				Data  json.RawMessage `json:"data"`
			}
			if ws.ReadJSON(&msg) != nil {
				break
			}
			mu.Lock()
			if msg.State {
				lastState = msg.Data
			}
			for _, p := range peers {
				if p.authed && p.dc != nil && (msg.To == "" || msg.To == p.id) {
					_ = p.dc.SendText(string(msg.Data))
				}
			}
			mu.Unlock()
		}
		mu.Lock()
		if hostSock == ws {
			hostSock = nil
		}
		mu.Unlock()
	})
	log.Printf("listener udp %s:%d", *hostAddr, *udpPort)
	log.Printf("guest  http://localhost:%d/guest.html?lite&key=%s#%s", *httpPort, *roomKey, fragment)
	must(http.ListenAndServe(fmt.Sprintf(":%d", *httpPort), nil))
}
