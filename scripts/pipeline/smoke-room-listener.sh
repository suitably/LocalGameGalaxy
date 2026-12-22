#!/usr/bin/env bash
# Unpacks a Linux server archive, starts the server in it and checks that
# GET /api/room-listener answers "available": true (#1138).
# Usage: scripts/pipeline/smoke-room-listener.sh <port> <server-archive.tar.gz>
# Fails when the listener is not ready within SMOKE_TIMEOUT seconds (30).
# Needs a free UDP port 47800 (ROOM_LISTENER_UDP_PORT overrides it).
set -u

port="${1:?port missing}"
archive="${2:?archive missing}"
timeout_sec="${SMOKE_TIMEOUT:-30}"

workdir="$(mktemp -d)"
log="$workdir/server.log"
pid=""

cleanup() {
  if [ -n "$pid" ]; then
    kill "$pid" 2>/dev/null
    wait "$pid" 2>/dev/null
  fi
  rm -rf "$workdir"
}
trap cleanup EXIT

tar -xzf "$archive" -C "$workdir" || exit 1
token="smoke-$$-$RANDOM$RANDOM"

# from inside the folder, like the launchers; nothing of the caller's environment redirects the lookup
(
  cd "$workdir" &&
    unset ROOM_LISTENER ROOM_LISTENER_BIN ROOM_LISTENER_DIR CONFIG_PATH &&
    PORT="$port" SECURITY_TOKEN="$token" NO_BROWSER=true exec ./nexumia-server-linux
) >"$log" 2>&1 &
pid=$!

body=""
for _ in $(seq 1 "$timeout_sec"); do
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "smoke-room-listener: the server exited early" >&2
    tail -n 40 "$log" >&2
    exit 1
  fi
  body="$(curl -fsS -H "Authorization: Bearer $token" "http://127.0.0.1:$port/api/room-listener" 2>/dev/null || true)"
  if printf '%s' "$body" | grep -q '"available":true'; then
    echo "smoke-room-listener: the listener is available on port $port"
    exit 0
  fi
  sleep 1
done

echo "smoke-room-listener: not available within ${timeout_sec}s, last answer: ${body:-none}" >&2
tail -n 40 "$log" >&2
exit 1
