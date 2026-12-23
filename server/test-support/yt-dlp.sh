#!/bin/sh
# Stand-in for yt-dlp in tests, copied into a folder first in PATH: writes the file of an audio
# download and succeeds at everything else without doing anything.
out=""; prev=""
for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done
case "$*" in *--extract-audio*) echo audio > "$out" ;; esac
exit 0
