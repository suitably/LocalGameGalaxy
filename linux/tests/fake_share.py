"""The sharing routes of the stand-in server: one share, and another host
that shares two songs. The code "c0de" connects; a copy finishes after two
status reads, and the second song fails. A host named "flaky" fails to
give its list twice. One device is remembered on each side."""
import time

CODE = "c0ffee00c0ffee00c0ffee00"
ITEMS = [
    {"kind": "song", "id": "s1", "title": "Waterloo", "creator": "ABBA", "bytes": 4_000_000,
     "folderExists": False, "files": 3, "folder": "ABBA - Waterloo"},
    {"kind": "song", "id": "s2", "title": "Halo", "creator": "Beyoncé", "bytes": 6_000_000,
     "folderExists": True, "files": 3, "folder": "Beyonce - Halo"},
]
# The first shared song is here with other lyrics (addresses "lyrics…").
LYRICS = [
    {"id": "s1", "theirs": {"changedAt": 1798761600000, "aiSync": "Desktop"},
     "ours": {"changedAt": 1798761600000, "aiSync": None}},
]
STEMS = [
    {"id": "s1", "title": "Waterloo", "artist": "ABBA", "recording": "same", "bytes": 1_000_000},
    {"id": "s2", "title": "Halo", "artist": "Beyoncé", "recording": "different",
     "bytes": 2_000_000},
]
AUTO_ITEMS = [
    {"songId": "a1", "title": "Waterloo", "artist": "ABBA", "state": "waiting", "error": None},
    {"songId": "a2", "title": "Halo", "artist": "Beyoncé", "state": "failed", "error": "no"},
]
# The library: one separated, one to separate, one without a recording
# (a stream) and one stored on the other host.
SONGS = [
    {"id": "l1", "title": "Waterloo", "artist": "ABBA", "hasSeparation": True},
    {"id": "l2", "title": "Halo", "artist": "Beyoncé", "hasSeparation": False},
    {"id": "l3", "title": "Take On Me", "artist": "a-ha", "hasSeparation": False},
    {"id": "r1", "title": "Yesterday", "artist": "The Beatles", "hasSeparation": False,
     "origin": {"hostId": "h1", "name": "Desktop"}},
]
DAMAGED = '"song.mp3" arrived damaged (size or hash differs).'


class Share:
    def __init__(self):
        self.expires = 0
        self.connected = False
        self.jobs = []
        self.reads = 0
        self.remember = False
        self.grants = [{"id": "g1", "name": "Laptop", "createdAt": 1_800_000_000_000,
                        "lastUsedAt": None}]
        self.hosts = [{"id": "h1", "name": "Desktop", "url": "http://192.168.1.30:3000",
                       "createdAt": 1_800_000_000_000, "lastUsedAt": 1_800_000_000_000, "showSongs": True}]
        self.list_failures = 0
        self.announce = True
        self.found = [
            {"name": "<b>Desktop</b>", "address": "192.168.1.30:3000", "paired": True}
        ]
        self.other_lyrics = False
        self.requests = []
        self.starts = []
        self.download = None
        self.auto = {"enabled": False, "paused": False, "hostId": None, "blocked": None,
                     "runningOn": None, "items": []}

    def _auto_queue(self, path, body):
        if path.endswith("/backlog"):
            return 200, {"count": 2}
        items = self.auto["items"]
        if path == "/api/share/pull/auto":
            if body:
                self.auto.update(body)
                if body.get("enabled") and not items:
                    items.extend(AUTO_ITEMS)
        elif path.endswith("/retry"):
            for item in items:
                if path.endswith(f"/{item['songId']}/retry"):
                    item.update(state="waiting", error=None)
        else:
            self.auto["items"] = [i for i in items if not path.endswith("/" + i["songId"])]
        waiting = sum(i["state"] == "waiting" for i in self.auto["items"])
        return 200, {**self.auto, "waiting": waiting}

    def _process(self, path, body):
        if path == "/api/share/pull/process/hosts":
            return 200, {"hosts": [{"hostId": "h1", "name": "Desktop", "available": True,
                                    "reason": None}]}
        if path == "/api/share/pull/process" and body is None:
            return 200, {"tasks": self.requests}
        if path == "/api/share/pull/process":
            task = {"songId": body["songId"], "hostName": "Desktop", "state": "running",
                    "unreachable": False, "progress": 50, "bytesDone": 0, "bytesTotal": 0,
                    "error": None}
            self.requests = [task]
            return 200, task
        # DELETE of one request
        task = next(t for t in self.requests if path.endswith("/" + t["songId"]))
        task["state"] = "cancelled"
        return 200, task

    def _status(self):
        return {
            "active": bool(self.expires),
            "expiresAt": self.expires or None,
            "codePending": bool(self.expires),
            "peer": None,
            "address": "192.168.1.20:3000",
            "remember": self.remember,
        }

    def _pull(self):
        running = any(job["status"] in ("pending", "running") for job in self.jobs)
        source = {"url": "http://192.168.1.30:3000", "expiresAt": 0}
        return {
            "connected": self.connected,
            "source": source if self.connected else None,
            "running": running,
            "items": self.jobs,
        }

    def _advance(self):
        self.reads += 1
        if self.reads < 2:
            return
        for job in self.jobs:
            if job["status"] == "pending":
                failed = job["id"] == "s2"
                job["status"] = "error" if failed else "done"
                job["error"] = DAMAGED if failed else None
                job["bytesDone"] = job["bytesTotal"]

    def handle(self, path, body):
        """(status, answer) of a request; `body` is None for a GET."""
        now = int(time.time() * 1000)
        if path == "/api/share/remote":
            return 200, {"revision": 1, "devices": [], "download": self.download}
        if path == "/api/share/remote/download":
            self.download = {"id": body["songId"], "status": "running", "error": None}
            return 200, self.download
        if path == "/api/share/pull/process/songs":
            return 200, {"songIds": [s["id"] for s in SONGS if s["id"] != "l3"]}
        if path.startswith("/api/share/pull/auto"):
            return self._auto_queue(path, body)
        if path.startswith("/api/share/pull/process"):
            return self._process(path, body)
        if path == "/api/share/discovery":
            if body:
                self.announce = body["announce"]
            return 200, {"available": True, "canAnnounce": True,
                         "announce": self.announce, "hosts": self.found}
        if path == "/api/share/grants":
            return 200, {"grants": self.grants}
        if path.startswith("/api/share/grants/") and path.endswith("/confirm"):
            for grant in self.grants:
                if path.endswith(f"/{grant['id']}/confirm"):
                    grant["link"] = {"state": "confirmed"}
            return 200, {"grants": self.grants}
        if path.startswith("/api/share/grants/"):
            self.grants = [g for g in self.grants if not path.endswith("/" + g["id"])]
            return 200, {"grants": self.grants}
        if path == "/api/share/pull/hosts":
            return 200, {"hosts": self.hosts}
        if path.startswith("/api/share/pull/hosts/") and path.endswith("/confirm"):
            self.hosts = [
                h | {"link": {"state": "confirmed"}}
                if path.endswith(f"/{h['id']}/confirm")
                else h
                for h in self.hosts
            ]
            return 200, {"hosts": self.hosts}
        if path.startswith("/api/share/pull/hosts/") and body and "showSongs" in body:
            self.hosts = [
                h | {"showSongs": body["showSongs"]} if path.endswith("/" + h["id"]) else h
                for h in self.hosts
            ]
            return 200, {"hosts": self.hosts}
        if path.startswith("/api/share/pull/hosts/"):
            self.hosts = [h for h in self.hosts if not path.endswith("/" + h["id"])]
            return 200, {"hosts": self.hosts}
        if path == "/api/share/open":
            self.remember = body["remember"]
            self.expires = now + 7_200_000
            return 200, {"code": CODE, "codeExpiresAt": now + 600_000, "expiresAt": self.expires}
        if path == "/api/share/close":
            self.expires = 0
            return 200, self._status()
        if path == "/api/share/status":
            return 200, self._status()
        if path == "/api/share/pull/stems":
            return 200, {"checking": False, "total": 2, "checked": 2, "failed": 0,
                         "offers": STEMS if self.connected else []}
        if path == "/api/share/pull/lyrics":
            return 200, {"checking": False, "total": 1, "checked": 1, "failed": 0,
                         "offers": LYRICS if self.connected and self.other_lyrics else []}
        if path == "/api/share/pull/connect":
            if "hostId" not in body and body["code"] != "c0de":
                return 400, {"error": "The share has ended or the code was wrong."}
            self.connected, self.jobs = True, []
            self.other_lyrics = body.get("address", "").startswith("lyrics")
            self.list_failures = 2 if body.get("address", "").startswith("flaky") else 0
        elif path == "/api/share/pull/manifest":
            if self.list_failures:
                self.list_failures -= 1
                return 400, {"error": "The other server did not answer."}
            return 200, {"items": ITEMS}
        elif path == "/api/share/pull/start":
            self.reads = 0
            self.starts.append(body["items"])
            chosen = {item["id"] for item in body["items"]}
            self.jobs = [
                {"kind": i["kind"], "id": i["id"], "title": i["title"], "status": "pending",
                 "bytesDone": 0, "bytesTotal": i["bytes"], "error": None}
                for i in ITEMS
                if i["id"] in chosen
            ]
        elif path == "/api/share/pull/cancel":
            for job in self.jobs:
                if job["status"] in ("pending", "running"):
                    job["status"] = "cancelled"
        elif path == "/api/share/pull/disconnect":
            self.connected = False
        elif path == "/api/share/pull/status":
            self._advance()
        else:
            return 404, {}
        return 200, self._pull()
