package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/pem"
	"fmt"
	"log"
	"math/big"
	"net"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/pion/ice/v4"
	"github.com/pion/stun/v4"
	"github.com/pion/webrtc/v4"
)

const (
	// hostNamePrefix marks the handshake version in the host's ICE user name:
	// "wd1/<guest's ICE password>".
	hostNamePrefix = "wd1/"
	minIcePwdChars = 22
	denyFor        = 60 * time.Second
	certFileName   = "listener-cert.pem"

	// Connections whose channel is not open yet. Anyone in the network can start
	// one with a single packet, so they get only a part of the maxGuests slots.
	maxHalfOpen          = maxPending
	maxHalfOpenPerSource = 4
	// As long as a guest waits for its channel before it tries again
	// (DIRECT_CONNECT_TIMEOUT_MS in src/lib/webrtc/directLink/directClientLink.ts).
	openTimeout = 10 * time.Second
)

// loadCertificate returns the listener's certificate and the base64url
// SHA-256 of it. The file is created on first use and reused afterwards, so
// the join data in an invite link stays valid.
func loadCertificate(dir string) (webrtc.Certificate, string, error) {
	file := filepath.Join(dir, certFileName)
	if raw, err := os.ReadFile(file); err == nil {
		cert, err := webrtc.CertificateFromPEM(string(raw))
		if err != nil {
			return webrtc.Certificate{}, "", fmt.Errorf("%s: %w", file, err)
		}
		block, _ := pem.Decode(raw)
		return *cert, hashOf(block.Bytes), nil
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return webrtc.Certificate{}, "", err
	}
	serial, _ := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 62))
	tpl := &x509.Certificate{
		SerialNumber: serial, Subject: pkix.Name{CommonName: "nexumia-listener"},
		NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().AddDate(10, 0, 0),
	}
	der, err := x509.CreateCertificate(rand.Reader, tpl, tpl, &key.PublicKey, key)
	if err != nil {
		return webrtc.Certificate{}, "", err
	}
	parsed, err := x509.ParseCertificate(der)
	if err != nil {
		return webrtc.Certificate{}, "", err
	}
	cert := webrtc.CertificateFromX509(key, parsed)
	pemText, err := cert.PEM()
	if err != nil {
		return webrtc.Certificate{}, "", err
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return webrtc.Certificate{}, "", err
	}
	if err := os.WriteFile(file, []byte(pemText), 0o600); err != nil {
		return webrtc.Certificate{}, "", err
	}
	return cert, hashOf(der), nil
}

func hashOf(der []byte) string {
	sum := sha256.Sum256(der)
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

// guestPassword derives the guest's ICE password from the host name the guest
// chose ("wd1/<password>"), or "" if the packet is not from our handshake.
func guestPassword(hostName string) string {
	pwd, ok := strings.CutPrefix(hostName, hostNamePrefix)
	if !ok || len(pwd) < minIcePwdChars || len(pwd) > 256 {
		return ""
	}
	for _, c := range pwd {
		isIceChar := c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '+' || c == '/'
		if !isIceChar {
			return ""
		}
	}
	return pwd
}

// stunNames reads "<host name>:<guest name>" from a STUN binding request.
func stunNames(packet []byte) (hostName, guestName string, ok bool) {
	if !stun.IsMessage(packet) {
		return "", "", false
	}
	m := &stun.Message{Raw: append([]byte{}, packet...)}
	if m.Decode() != nil || m.Type != stun.BindingRequest {
		return "", "", false
	}
	var user stun.Username
	if user.GetFrom(m) != nil {
		return "", "", false
	}
	hostName, guestName, ok = strings.Cut(user.String(), ":")
	return hostName, guestName, ok && guestName != "" && !strings.ContainsAny(guestName, " \r\n")
}

// slot is one guest's connection, from its first packet until it ends.
type slot struct {
	source netip.Addr
	open   bool // its channel opened: the hub's limits count it now
}

// Acceptor turns first packets of unknown guests into peer connections.
type Acceptor struct {
	hub  *Hub
	cert webrtc.Certificate
	mux  *familyMux
	port int

	mu      sync.Mutex
	started map[string]*slot     // by host name: connections in progress or open
	denied  map[string]time.Time // host names of closed guests, until this time
}

// NewAcceptor binds the UDP port (0 picks a free one) for IPv4 and IPv6 and
// starts accepting. A machine without IPv6 serves IPv4 only.
func NewAcceptor(hub *Hub, cert webrtc.Certificate, port int) (*Acceptor, error) {
	conn, err := net.ListenUDP("udp4", &net.UDPAddr{Port: port})
	if err != nil {
		return nil, err
	}
	port = conn.LocalAddr().(*net.UDPAddr).Port
	a := &Acceptor{hub: hub, cert: cert, port: port, started: map[string]*slot{}, denied: map[string]time.Time{}}
	// The callback can fire before a.mux is complete; it waits for the lock in claim.
	a.mu.Lock()
	defer a.mu.Unlock()
	a.mux = &familyMux{v4: a.newMux(conn)}
	// Two sockets instead of a dual-stack one: "udp6" is IPv6 only, so both can
	// have the same port, and a failure here leaves IPv4 working.
	conn6, err := net.ListenUDP("udp6", &net.UDPAddr{Port: port})
	if err != nil {
		log.Printf("warning: no IPv6 on udp port %d, serving IPv4 only: %v", port, err)
	} else {
		a.mux.v6 = a.newMux(conn6)
	}
	return a, nil
}

func (a *Acceptor) newMux(conn *net.UDPConn) *ice.UDPMuxDefault {
	return ice.NewUDPMuxDefault(ice.UDPMuxParams{
		UDPConn: conn,
		// Called for packets no connection claims. Must not block; the slice is reused.
		OnUnhandledPacket: func(packet []byte, from netip.AddrPort) {
			// A link-local sender needs a zone, which SDP cannot carry. The join
			// data has no link-local address either.
			if from.Addr().Zone() != "" {
				return
			}
			hostName, guestName, ok := stunNames(packet)
			if !ok {
				return
			}
			pwd := guestPassword(hostName)
			if pwd == "" || !a.claim(hostName, from.Addr()) {
				return
			}
			go a.accept(hostName, guestName, pwd, from)
		},
	})
}

// Port is the bound UDP port.
func (a *Acceptor) Port() int { return a.port }

// Close stops accepting and releases the port in both families.
func (a *Acceptor) Close() { _ = a.mux.Close() }

// claim reserves a slot for a host name; false if the name is known or denied, or
// no slot is free. A guest refused for lack of a slot is not denied: the next of
// its STUN packets asks again.
func (a *Acceptor) claim(hostName string, source netip.Addr) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	now := time.Now()
	for name, until := range a.denied {
		if now.After(until) {
			delete(a.denied, name)
		}
	}
	if a.started[hostName] != nil || len(a.started) >= maxGuests {
		return false
	}
	source = source.Unmap()
	halfOpen, fromSource := 0, 0
	for _, s := range a.started {
		if s.open {
			continue
		}
		halfOpen++
		if s.source == source {
			fromSource++
		}
	}
	if halfOpen >= maxHalfOpen || fromSource >= maxHalfOpenPerSource {
		return false
	}
	if _, denied := a.denied[hostName]; denied || !a.hub.HasRoom() {
		return false
	}
	a.started[hostName] = &slot{source: source}
	return true
}

// opened marks a connection whose channel is open.
func (a *Acceptor) opened(hostName string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if s := a.started[hostName]; s != nil {
		s.open = true
	}
}

// release forgets a host name and ignores its packets for a while: a browser
// keeps sending STUN for a closed connection.
func (a *Acceptor) release(hostName string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.started[hostName] != nil {
		delete(a.started, hostName)
		a.denied[hostName] = time.Now().Add(denyFor)
	}
}

type channelConn struct {
	dc *webrtc.DataChannel
	pc *webrtc.PeerConnection
}

func (c channelConn) Send(text string) error { return c.dc.SendText(text) }
func (c channelConn) Close()                 { _ = c.pc.Close() }

// guestOffer rebuilds the offer of a guest from the sender of its first packet.
func guestOffer(guestName, guestPwd string, from netip.AddrPort) string {
	addr := from.Addr().Unmap()
	family := "IP4"
	if addr.Is6() {
		family = "IP6"
	}
	return strings.Join([]string{
		"v=0", fmt.Sprintf("o=- 0 0 IN %s %s", family, addr), "s=-", "t=0 0",
		fmt.Sprintf("m=application %d UDP/DTLS/SCTP webrtc-datachannel", from.Port()),
		fmt.Sprintf("c=IN %s %s", family, addr),
		"a=mid:0", "a=ice-ufrag:" + guestName, "a=ice-pwd:" + guestPwd,
		"a=fingerprint:sha-256 " + strings.TrimSuffix(strings.Repeat("00:", 32), ":"),
		"a=setup:active", "a=sctp-port:5000", "a=max-message-size:262144",
		fmt.Sprintf("a=candidate:1 1 UDP 2130706431 %s %d typ host", addr, from.Port()), "",
	}, "\r\n")
}

func (a *Acceptor) accept(hostName, guestName, guestPwd string, from netip.AddrPort) {
	se := webrtc.SettingEngine{}
	a.mu.Lock()
	mux := a.mux
	a.mu.Unlock()
	se.SetICEUDPMux(mux)
	se.SetLite(true)
	se.SetICECredentials(hostName, hostName)
	se.DisableCertificateFingerprintVerification(true)
	networks := []webrtc.NetworkType{webrtc.NetworkTypeUDP4}
	if mux.v6 != nil {
		networks = append(networks, webrtc.NetworkTypeUDP6)
	}
	se.SetNetworkTypes(networks)
	se.SetIncludeLoopbackCandidate(true)
	_ = se.SetAnsweringDTLSRole(webrtc.DTLSRoleServer)
	pc, err := webrtc.NewAPI(webrtc.WithSettingEngine(se)).NewPeerConnection(webrtc.Configuration{
		Certificates: []webrtc.Certificate{a.cert},
	})
	if err != nil {
		a.release(hostName)
		return
	}
	var once sync.Once
	seat := &guestSeat{hub: a.hub}
	end := func() {
		once.Do(func() {
			a.release(hostName)
			seat.leave()
			_ = pc.Close()
		})
	}
	pc.OnConnectionStateChange(func(s webrtc.PeerConnectionState) {
		// "disconnected" (10 s without a packet) can recover, as in the web app; ICE
		// reports "failed" after another 25 s.
		if s == webrtc.PeerConnectionStateFailed || s == webrtc.PeerConnectionStateClosed {
			end()
		}
	})
	var taken atomic.Bool
	pc.OnDataChannel(func(dc *webrtc.DataChannel) {
		if taken.Swap(true) {
			return // one channel per guest
		}
		conn := channelConn{dc: dc, pc: pc}
		dc.OnOpen(func() {
			if !seat.take(conn) {
				end()
				return
			}
			a.opened(hostName)
		})
		dc.OnMessage(func(m webrtc.DataChannelMessage) {
			if m.IsString && !seat.frame(conn, string(m.Data)) {
				end()
			}
		})
		dc.OnClose(end)
	})

	// The guest's offer never arrives; it is rebuilt from its first packet.
	offer := guestOffer(guestName, guestPwd, from)
	if err := pc.SetRemoteDescription(webrtc.SessionDescription{Type: webrtc.SDPTypeOffer, SDP: offer}); err != nil {
		log.Printf("guest offer rejected: %v", err)
		end()
		return
	}
	answer, err := pc.CreateAnswer(nil)
	if err == nil {
		err = pc.SetLocalDescription(answer)
	}
	if err != nil {
		log.Printf("answer failed: %v", err)
		end()
		return
	}
	// A guest that never opens its channel does not hold a slot for long.
	time.AfterFunc(openTimeout, func() {
		if !seat.taken() {
			end()
		}
	})
}
