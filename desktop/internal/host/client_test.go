package host

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
)

// fakeServer answers like the companion server with the master token "tok".
func fakeServer(t *testing.T, health string, rooms int, body string) int {
	t.Helper()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(health)) })
	mux.HandleFunc("GET /api/room-listener", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer tok" {
			rooms = http.StatusUnauthorized
		}
		w.WriteHeader(rooms)
		_, _ = w.Write([]byte(body))
	})
	mux.HandleFunc("POST /api/pair/code", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"code":"c0de"}`))
	})
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	_, port, err := net.SplitHostPort(server.Listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	number, err := strconv.Atoi(port)
	if err != nil {
		t.Fatal(err)
	}
	return number
}

func TestCheckReadiness(t *testing.T) {
	const ok, off = `{"status":"ok"}`, `{"available":false}`
	for name, c := range map[string]struct {
		health string
		status int
		body   string
		token  string
		want   Readiness
	}{
		"own server":       {ok, 200, off, "tok", Ready},
		"not healthy yet":  {`{"status":"starting"}`, 200, off, "tok", Waiting},
		"not json":         {`<html>`, 200, off, "tok", Waiting},
		"other token":      {ok, 200, off, "other", Foreign},
		"without route":    {ok, 404, "", "tok", Foreign},
		"other answer":     {ok, 200, `[]`, "tok", Foreign},
		"no such field":    {ok, 200, `{}`, "tok", Foreign},
		"server has error": {ok, 503, "", "tok", Waiting},
	} {
		port := fakeServer(t, c.health, c.status, c.body)
		if got := CheckReadiness(context.Background(), port, c.token); got != c.want {
			t.Errorf("%s: %v, want %v", name, got, c.want)
		}
	}
}

func TestRoomListenerCodeAndPort(t *testing.T) {
	ctx := context.Background()
	port := fakeServer(t, `{"status":"ok"}`, 200, `{"available":true}`)
	if !RoomListener(ctx, port, "tok") {
		t.Error("the listener is available")
	}
	if code, err := PairingCode(ctx, port, "tok"); err != nil || code != "c0de" {
		t.Errorf("PairingCode = %q, %v", code, err)
	}
	if !PortBusy(port) {
		t.Error("the port is busy")
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	free := listener.Addr().(*net.TCPAddr).Port
	listener.Close()
	if PortBusy(free) {
		t.Error("the port is free")
	}
	if got := CheckReadiness(ctx, free, "tok"); got != Waiting {
		t.Errorf("nothing listens: %v", got)
	}
}
