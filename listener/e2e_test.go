package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net"
	"net/http/httptest"
	"net/netip"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"github.com/pion/ice/v4"
	"github.com/pion/webrtc/v4"
)

// testGuest does what the guest page does: an unchanged offer and an answer
// built from address, port and certificate hash only.
type testGuest struct {
	pc     *webrtc.PeerConnection
	dc     *webrtc.DataChannel
	frames chan string
	open   chan struct{}
	closed chan struct{}
}

func dialGuest(t *testing.T, port int, certHash string) *testGuest {
	t.Helper()
	return dialGuestAt(t, "127.0.0.1", port, certHash)
}

func dialGuestAt(t *testing.T, address string, port int, certHash string) *testGuest {
	t.Helper()
	family, network := "IP4", webrtc.NetworkTypeUDP4
	if strings.Contains(address, ":") {
		family, network = "IP6", webrtc.NetworkTypeUDP6
	}
	se := webrtc.SettingEngine{}
	se.SetIncludeLoopbackCandidate(true)
	se.SetNetworkTypes([]webrtc.NetworkType{network})
	if network == webrtc.NetworkTypeUDP6 {
		// pion does not collect ::1 by itself; a mux bound to it is taken as is.
		conn, err := net.ListenUDP("udp6", &net.UDPAddr{IP: net.IPv6loopback})
		if err != nil {
			t.Fatal(err)
		}
		mux := ice.NewUDPMuxDefault(ice.UDPMuxParams{UDPConn: conn})
		t.Cleanup(func() { _ = mux.Close() })
		se.SetICEUDPMux(mux)
	}
	pc, err := webrtc.NewAPI(webrtc.WithSettingEngine(se)).NewPeerConnection(webrtc.Configuration{})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = pc.Close() })
	dc, err := pc.CreateDataChannel("room", nil)
	if err != nil {
		t.Fatal(err)
	}
	g := &testGuest{pc: pc, dc: dc, frames: make(chan string, 16), open: make(chan struct{}), closed: make(chan struct{})}
	dc.OnOpen(func() { close(g.open) })
	dc.OnClose(func() { close(g.closed) })
	dc.OnMessage(func(m webrtc.DataChannelMessage) { g.frames <- string(m.Data) })

	offer, err := pc.CreateOffer(nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := pc.SetLocalDescription(offer); err != nil {
		t.Fatal(err)
	}
	pwd := regexp.MustCompile(`a=ice-pwd:(\S+)`).FindStringSubmatch(pc.LocalDescription().SDP)[1]
	sum, _ := base64.RawURLEncoding.DecodeString(certHash)
	hex := make([]string, len(sum))
	for i, b := range sum {
		hex[i] = fmt.Sprintf("%02X", b)
	}
	hostName := hostNamePrefix + pwd
	answer := strings.Join([]string{
		"v=0", fmt.Sprintf("o=- 0 0 IN %s %s", family, address), "s=-", "t=0 0", "a=ice-lite",
		fmt.Sprintf("m=application %d UDP/DTLS/SCTP webrtc-datachannel", port), fmt.Sprintf("c=IN %s %s", family, address),
		"a=mid:0", "a=ice-ufrag:" + hostName, "a=ice-pwd:" + hostName,
		"a=fingerprint:sha-256 " + strings.Join(hex, ":"), "a=setup:passive",
		"a=sctp-port:5000", "a=max-message-size:262144",
		fmt.Sprintf("a=candidate:1 1 UDP 2130706431 %s %d typ host", address, port), "a=end-of-candidates", "",
	}, "\r\n")
	if err := pc.SetRemoteDescription(webrtc.SessionDescription{Type: webrtc.SDPTypeAnswer, SDP: answer}); err != nil {
		t.Fatal(err)
	}
	return g
}

func (g *testGuest) waitOpen(t *testing.T) {
	t.Helper()
	select {
	case <-g.open:
	case <-time.After(10 * time.Second):
		t.Fatal("guest channel did not open")
	}
}

func (g *testGuest) next(t *testing.T) string {
	t.Helper()
	select {
	case f := <-g.frames:
		return f
	case <-time.After(5 * time.Second):
		t.Fatal("guest received nothing")
		return ""
	}
}

type testHost struct{ ws *websocket.Conn }

func dialHost(t *testing.T, url string) *testHost {
	t.Helper()
	ws, _, err := websocket.DefaultDialer.Dial(url, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ws.Close() })
	return &testHost{ws: ws}
}

func (h *testHost) next(t *testing.T) hostFrame {
	t.Helper()
	_ = h.ws.SetReadDeadline(time.Now().Add(10 * time.Second))
	_, raw, err := h.ws.ReadMessage()
	if err != nil {
		t.Fatalf("host page received nothing: %v", err)
	}
	var f hostFrame
	_ = json.Unmarshal(raw, &f)
	return f
}

func (h *testHost) send(t *testing.T, f hostFrame) {
	t.Helper()
	if err := h.ws.WriteJSON(f); err != nil {
		t.Fatal(err)
	}
}

func startListener(t *testing.T) (port int, certHash, hostURL string) {
	t.Helper()
	cert, certHash, err := loadCertificate(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	hub := NewHub()
	acceptor, err := NewAcceptor(hub, cert, 0)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(acceptor.Close)
	control := httptest.NewServer(controlHandler(hub, "secret"))
	t.Cleanup(control.Close)
	return acceptor.Port(), certHash, "ws" + strings.TrimPrefix(control.URL, "http") + "/host?token="
}

func TestGuestJoinsWithAddressPortAndHashOnly(t *testing.T) {
	port, certHash, hostURL := startListener(t)
	host := dialHost(t, hostURL+"secret")
	if f := host.next(t); f.T != "roster" {
		t.Fatalf("first frame: %+v", f)
	}

	anna := dialGuest(t, port, certHash)
	anna.waitOpen(t)
	if err := anna.dc.SendText(`{"id":"anna"}`); err != nil {
		t.Fatal(err)
	}
	hello := host.next(t)
	if hello.T != "hello" || hello.Data != `{"id":"anna"}` {
		t.Fatalf("hello: %+v", hello)
	}
	host.send(t, hostFrame{T: "admit", Peer: hello.Peer, ID: "anna"})
	if f := anna.next(t); f != welcomeFrame {
		t.Fatalf("welcome: %q", f)
	}
	_ = anna.dc.SendText("move 7")
	if f := host.next(t); f.T != "msg" || f.From != "anna" || f.Data != "move 7" {
		t.Fatalf("msg: %+v", f)
	}
	host.send(t, hostFrame{T: "send", Data: "state 1"})
	if f := anna.next(t); f != "state 1" {
		t.Fatalf("state: %q", f)
	}

	// A second guest on the same port.
	ben := dialGuest(t, port, certHash)
	ben.waitOpen(t)
	_ = ben.dc.SendText("hello ben")
	hello = host.next(t)
	host.send(t, hostFrame{T: "admit", Peer: hello.Peer, ID: "ben"})
	if f := ben.next(t); f != welcomeFrame {
		t.Fatalf("welcome: %q", f)
	}
	host.send(t, hostFrame{T: "send", To: []string{"ben"}, Data: "only ben"})
	if f := ben.next(t); f != "only ben" {
		t.Fatalf("addressed frame: %q", f)
	}

	// The host page reloads: guests stay, the new page gets the roster.
	_ = host.ws.Close()
	host = dialHost(t, hostURL+"secret")
	if f := host.next(t); f.T != "roster" || len(f.IDs) != 2 {
		t.Fatalf("roster after reload: %+v", f)
	}
	host.send(t, hostFrame{T: "send", Data: "state 2"})
	if f := anna.next(t); f != "state 2" {
		t.Fatalf("after host reload: %q", f)
	}

	// A guest leaves.
	_ = ben.pc.Close()
	if f := host.next(t); f.T != "left" || f.ID != "ben" {
		t.Fatalf("left: %+v", f)
	}
}

// One guest per family on the same port, both in the same room.
func TestGuestsJoinOverIPv6AndIPv4(t *testing.T) {
	probe, err := net.ListenPacket("udp6", "[::1]:0")
	if err != nil {
		t.Skipf("no IPv6 on this machine: %v", err)
	}
	_ = probe.Close()
	port, certHash, hostURL := startListener(t)
	host := dialHost(t, hostURL+"secret")
	host.next(t)
	for _, address := range []string{"::1", "127.0.0.1"} {
		guest := dialGuestAt(t, address, port, certHash)
		guest.waitOpen(t)
		_ = guest.dc.SendText("hello")
		hello := host.next(t)
		if hello.T != "hello" {
			t.Fatalf("%s: hello: %+v", address, hello)
		}
		host.send(t, hostFrame{T: "admit", Peer: hello.Peer, ID: address})
		if f := guest.next(t); f != welcomeFrame {
			t.Fatalf("%s: welcome: %q", address, f)
		}
		_ = guest.dc.SendText("move")
		if f := host.next(t); f.T != "msg" || f.From != address || f.Data != "move" {
			t.Fatalf("%s: msg: %+v", address, f)
		}
	}
}

func TestIPv6PortTakenKeepsIPv4(t *testing.T) {
	taken, err := net.ListenUDP("udp6", &net.UDPAddr{})
	if err != nil {
		t.Skipf("no IPv6 on this machine: %v", err)
	}
	defer taken.Close()
	cert, certHash, err := loadCertificate(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	port := taken.LocalAddr().(*net.UDPAddr).Port
	acceptor, err := NewAcceptor(NewHub(), cert, port)
	if err != nil {
		t.Fatalf("IPv4 did not start: %v", err)
	}
	t.Cleanup(acceptor.Close)
	dialGuest(t, port, certHash).waitOpen(t)
}

func TestGuestOfferNamesTheAddressFamily(t *testing.T) {
	for from, want := range map[string]string{
		"192.168.1.5:4000":          "IN IP4 192.168.1.5\r\n",
		"[::ffff:192.168.1.5]:4000": "IN IP4 192.168.1.5\r\n",
		"[fd00::5]:4000":            "IN IP6 fd00::5\r\n",
	} {
		offer := guestOffer("name", "password", netip.MustParseAddrPort(from))
		address := strings.TrimSpace(want[len("IN IP4 "):])
		if strings.Count(offer, want) != 2 || !strings.Contains(offer, " "+address+" 4000 typ host\r\n") {
			t.Errorf("%s: %q", from, offer)
		}
	}
}

func TestRejectedGuestIsClosed(t *testing.T) {
	port, certHash, hostURL := startListener(t)
	host := dialHost(t, hostURL+"secret")
	host.next(t)
	stranger := dialGuest(t, port, certHash)
	stranger.waitOpen(t)
	_ = stranger.dc.SendText("wrong key")
	hello := host.next(t)
	host.send(t, hostFrame{T: "drop", Peer: hello.Peer})
	select {
	case <-stranger.closed:
	case <-time.After(10 * time.Second):
		t.Fatal("rejected guest stayed connected")
	}
}

func TestWrongCertificateHashDoesNotConnect(t *testing.T) {
	port, _, _ := startListener(t)
	wrong := base64.RawURLEncoding.EncodeToString(make([]byte, 32))
	guest := dialGuest(t, port, wrong)
	select {
	case <-guest.open:
		t.Fatal("guest connected to a listener with another certificate")
	case <-time.After(3 * time.Second):
	}
}

func TestHostSocketNeedsTheToken(t *testing.T) {
	_, _, hostURL := startListener(t)
	if _, resp, err := websocket.DefaultDialer.Dial(hostURL+"wrong", nil); err == nil || resp == nil || resp.StatusCode != 403 {
		t.Fatalf("socket opened without the token: %v", err)
	}
}

func TestCertificateIsReused(t *testing.T) {
	dir := t.TempDir()
	_, first, err := loadCertificate(dir)
	if err != nil {
		t.Fatal(err)
	}
	_, second, err := loadCertificate(dir)
	if err != nil || first != second || len(first) != 43 {
		t.Fatalf("hash changed or malformed: %q %q %v", first, second, err)
	}
}
