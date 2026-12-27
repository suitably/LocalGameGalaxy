#!/usr/bin/env bash
# Puts the server's files for one system into a folder, in the layout of the release archives
# (nexumia-server-*, nexumia-listener, scripts/, licences) without the terminal launchers.
# Usage: stage-server.sh <goos> <goarch> <folder> [<release archive>]
# Without an archive the server is built from server/ with the same commands as release.yml; that
# works only for the system and CPU this runs on. Needs `npm ci` in server/, Node and Go.
set -euo pipefail

goos="${1:?goos}" goarch="${2:?goarch}" out="${3:?folder}" archive="${4:-}"
root="$(cd "$(dirname "$0")/../.." && pwd)"

case "$goos" in
  linux) server=nexumia-server-linux target=linux ;;
  darwin) server=nexumia-server-macos target=macos ;;
  windows) server=nexumia-server-win.exe target=win ;;
  *) echo "stage-server: unknown system $goos" >&2; exit 2 ;;
esac
listener=nexumia-listener
[ "$goos" = windows ] && listener=nexumia-listener.exe
cpu=x64
[ "$goarch" = arm64 ] && cpu=arm64

rm -rf "$out"
mkdir -p "$out/scripts"
out="$(cd "$out" && pwd)"

if [ -n "$archive" ]; then
  unpacked="$(mktemp -d)"
  trap 'rm -rf "$unpacked"' EXIT
  archive="$(cd "$(dirname "$archive")" && pwd)/$(basename "$archive")"
  case "$archive" in
    # Git Bash on the Windows runner has no unzip; 7z is preinstalled there
    *.zip) if command -v unzip >/dev/null; then unzip -q "$archive" -d "$unpacked"; else (cd "$unpacked" && 7z x -y "$archive" >/dev/null); fi ;;
    *) tar -xzf "$archive" -C "$unpacked" ;;
  esac
  cp "$unpacked/$server" "$out/"
  cp "$unpacked/scripts/align_lyrics.py" "$out/scripts/"
  # the ARM64 archives do not ship the listener
  if [ -f "$unpacked/$listener" ]; then cp "$unpacked/$listener" "$out/"; fi
else
  (
    cd "$root/server"
    npm run bundle
    npx pkg dist/nexumia-server.cjs --targets "node24-$target-$cpu" --output "$out/$server"
  )
  cp "$root/server/src/scripts/align_lyrics.py" "$out/scripts/"
fi
if [ ! -f "$out/$listener" ]; then
  (
    cd "$root/listener"
    CGO_ENABLED=0 GOOS="$goos" GOARCH="$goarch" go build -trimpath -ldflags "-s -w" -o "$out/$listener" .
  )
fi

# AGPL licence text and the licences of everything in the package
cp "$root/LICENSE" "$out/"
notices="$out/THIRD_PARTY_LICENSES.txt"
(cd "$root" && node scripts/check-licences.mjs --notice server --out "$notices")
sh "$root/listener/notices.sh" >>"$notices"
sh "$root/listener/notices.sh" "$root/desktop" 'nexumia-host (desktop app)' >>"$notices"
chmod +x "$out/$server" "$out/$listener"
