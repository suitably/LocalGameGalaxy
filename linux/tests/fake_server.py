"""Stands in for the Nexumia server in tests: prints its start lines and
answers /health, /api/pair/code, /api/usdb/jobs and /api/room-listener
(available when FAKE_ROOM_LISTENER is set) and library sharing
(fake_share.py). FAKE_MODE=crash exits at once,
FAKE_MODE=hang never listens."""
import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit

import fake_share

SHARE = fake_share.Share()
TOKEN = os.environ.get("SECURITY_TOKEN", "")
JOBS = [
    {
        "jobId": "a1",
        "usdbId": "1",
        "artist": "Queen",
        "title": "Bohemian Rhapsody",
        "videoMode": "stream",
        "songId": None,
        "status": "running",
        "progress": 55,
        "error": None,
        "log": ["Writing to /home/me/Music"],
    },
    {
        "jobId": "b2",
        "usdbId": "2",
        "artist": "ABBA",
        "title": "Waterloo",
        "videoMode": "stream",
        "songId": None,
        "status": "pending",
        "progress": 0,
        "error": None,
        "log": [],
    },
]


class Handler(BaseHTTPRequestHandler):
    def _send(self, status, body, headers=None):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(data)

    def _authorized(self):
        if self.headers.get("Authorization") == f"Bearer {TOKEN}":
            return True
        self._send(401, {"error": "Unauthorized"})
        return False

    def _songs(self):
        query = parse_qs(urlsplit(self.path).query)
        limit = int(query.get("limit", ["10000"])[0])
        start = (int(query.get("page", ["1"])[0]) - 1) * limit
        listed = fake_share.SONGS
        if query.get("remote") != ["1"]:
            listed = [song for song in listed if "origin" not in song]
        total = {"X-Total-Count": str(len(listed))}
        self._send(200, listed[start : start + limit], total)

    def do_GET(self):
        if self.path.startswith("/api/songs?"):
            if self._authorized():
                self._songs()
        elif self.path.startswith("/api/share/"):
            if self._authorized():
                self._send(*SHARE.handle(self.path, None))
        elif self.path == "/health":
            self._send(200, {"status": "ok"})
        elif self.path not in ("/api/usdb/jobs", "/api/room-listener"):
            self._send(404, {})
        elif not self._authorized():
            return
        elif self.path == "/api/usdb/jobs":
            self._send(200, JOBS)
        elif not os.environ.get("FAKE_ROOM_LISTENER"):
            self._send(200, {"available": False})
        else:
            self._send(
                200,
                {
                    "available": True,
                    "udpPort": 47800,
                    "certHash": "c" * 43,
                    "addresses": ["192.168.1.20"],
                    "controlUrl": "ws://127.0.0.1:41234/host?token=secret",
                },
            )

    def do_PUT(self):
        if not self.path.startswith("/api/share/"):
            self._send(404, {})
            return
        length = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(length) or b"{}")
        if self._authorized():
            self._send(*SHARE.handle(self.path, body))

    def do_DELETE(self):
        if not self.path.startswith("/api/share/"):
            self._send(404, {})
        elif self._authorized():
            self._send(*SHARE.handle(self.path, None))

    def do_PUT(self):
        self.do_POST()

    def do_POST(self):
        if self.path.startswith("/api/share/"):
            length = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(length) or b"{}")
            if self._authorized():
                self._send(*SHARE.handle(self.path, body))
        elif self.path != "/api/pair/code":
            self._send(404, {})
        elif self._authorized():
            self._send(200, {"code": "c0ffee", "expiresAt": 0})

    def log_message(self, *_):
        pass


if os.environ.get("FAKE_MODE") == "crash":
    print("Error: listen EADDRINUSE", flush=True)
    sys.exit(1)
if os.environ.get("FAKE_MODE") == "hang":
    time.sleep(60)
    sys.exit(1)
server = HTTPServer(("127.0.0.1", int(os.environ["PORT"])), Handler)
print(f"🔑 Security Token:  {TOKEN}", flush=True)
print(f"📁 Music: {os.environ.get('MUSIC_DIR')}", flush=True)
server.serve_forever()
