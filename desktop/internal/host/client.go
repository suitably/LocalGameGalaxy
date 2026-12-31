package host

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Readiness is what answers on the server's port.
type Readiness int

const (
	Waiting Readiness = iota // no usable answer yet
	Ready
	Foreign // another program answers on the port
)

// Never through a system proxy: the server is on this computer.
var client = &http.Client{
	Transport:     &http.Transport{Proxy: nil, DisableKeepAlives: true},
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func call(ctx context.Context, method string, port int, path, token string, answer any) (int, error) {
	address := "http://" + net.JoinHostPort("127.0.0.1", strconv.Itoa(port)) + path
	var body io.Reader
	if method == http.MethodPost {
		body = strings.NewReader("{}")
	}
	request, err := http.NewRequestWithContext(ctx, method, address, body)
	if err != nil {
		return 0, err
	}
	request.Header.Set("Content-Type", "application/json")
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	response, err := client.Do(request)
	if err != nil {
		return 0, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return response.StatusCode, fmt.Errorf("the server answered %d", response.StatusCode)
	}
	content, err := io.ReadAll(io.LimitReader(response.Body, 1<<20))
	if err != nil {
		return response.StatusCode, err
	}
	return response.StatusCode, json.Unmarshal(content, answer)
}

// CheckReadiness asks whether the server of this run answers. /health needs no token, so any
// server on the port passes it; only this run's server knows the master token.
func CheckReadiness(ctx context.Context, port int, token string) Readiness {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	var health struct {
		Status string `json:"status"`
	}
	if _, err := call(ctx, http.MethodGet, port, "/health", "", &health); err != nil || health.Status != "ok" {
		return Waiting
	}
	_, status, err := roomListener(ctx, port, token)
	switch {
	case err == nil:
		return Ready
	case status == 0 || status >= 500:
		return Waiting
	default:
		// 401 is another Nexumia server, 404 one without this route.
		return Foreign
	}
}

// RoomListener reports whether direct party rooms are available on this computer.
func RoomListener(ctx context.Context, port int, token string) bool {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	available, _, err := roomListener(ctx, port, token)
	return err == nil && available
}

// The answer also holds the listener's host token (controlUrl), which is dropped here.
func roomListener(ctx context.Context, port int, token string) (bool, int, error) {
	var answer struct {
		Available *bool `json:"available"`
	}
	status, err := call(ctx, http.MethodGet, port, "/api/room-listener", token, &answer)
	if err != nil {
		return false, status, err
	}
	if answer.Available == nil {
		return false, status, errors.New("not a Nexumia server")
	}
	return *answer.Available, status, nil
}

// PairingCode asks for a fresh one-time code (POST /api/pair/code, master token).
func PairingCode(ctx context.Context, port int, token string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var answer struct {
		Code string `json:"code"`
	}
	if _, err := call(ctx, http.MethodPost, port, "/api/pair/code", token, &answer); err != nil {
		return "", err
	}
	if answer.Code == "" {
		return "", errors.New("the server sent no pairing code")
	}
	return answer.Code, nil
}

// PairingURL is the web app's server settings with a one-time code. The browser trades the code
// for its own API key (server/src/core/pairing.ts).
func PairingURL(gameURL string, port int, code string) string {
	query := url.Values{"pair": {"http://localhost:" + strconv.Itoa(port)}, "code": {code}}
	return strings.TrimRight(gameURL, "/") + "/settings/connectivity?" + query.Encode()
}

// PortBusy reports whether a program already answers on the port. It connects instead of
// listening: a listening program that is new to Windows makes the firewall ask.
func PortBusy(port int) bool {
	for _, address := range []string{"127.0.0.1", "::1"} {
		conn, err := net.DialTimeout("tcp", net.JoinHostPort(address, strconv.Itoa(port)), time.Second)
		if err == nil {
			conn.Close()
			return true
		}
	}
	return false
}
