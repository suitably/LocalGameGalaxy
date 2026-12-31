#!/usr/bin/env bash
# Installs or opens a download of the desktop app as a user gets it and runs its self-test: the
# bundled server starts, accepts the app, gives a pairing code, and the room listener is ready.
# Usage: scripts/pipeline/smoke-desktop-app.sh <nexumia-host-*.AppImage|.dmg|-setup.exe>
# Run it on the system the download is for. Needs the free ports TCP 3000 and UDP 47800.
# The tray icon and the control page are not checked.
set -euo pipefail

file="${1:?file missing}"
case "$file" in
  *.AppImage)
    chmod +x "$file"
    # CI runners have no FUSE
    APPIMAGE_EXTRACT_AND_RUN=1 "$file" --self-test
    ;;
  *.dmg)
    mount="$(mktemp -d)"
    hdiutil attach -quiet -nobrowse -readonly -mountpoint "$mount" "$file"
    # Unmounting is clean-up: the image can still be busy right after the app ends (exit code 16),
    # and a failing trap would turn a passed self-test into a failed release.
    trap 'hdiutil detach -quiet -force "$mount" || echo "smoke-desktop-app: $mount is still mounted" >&2' EXIT
    "$mount/Nexumia Host.app/Contents/MacOS/nexumia-host" --self-test
    ;;
  *.exe)
    # /S: silent; Git Bash must not take it for a path
    MSYS_NO_PATHCONV=1 "$file" /S
    folder="$(cygpath "$LOCALAPPDATA")/Programs/Nexumia Host"
    "$folder/nexumia-host.exe" --self-test
    MSYS_NO_PATHCONV=1 "$folder/uninstall.exe" /S
    ;;
  *) echo "smoke-desktop-app: unknown file type: $file" >&2; exit 2 ;;
esac
echo "smoke-desktop-app: $file ok"
