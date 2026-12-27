#!/bin/sh
# Prints the licence texts of everything compiled into nexumia-listener (Go and its modules),
# for the release archives and the Docker image. Run from anywhere; needs the Go toolchain.
# Usage: notices.sh [<module folder> <heading>] (default: this folder; desktop/ uses it too)
set -eu
cd "${1:-$(dirname "$0")}"
heading="${2:-nexumia-listener (room listener)}"

# union over the shipped platforms: some modules are only linked on one of them
modules="$(for os in linux windows darwin; do
  GOOS="$os" CGO_ENABLED=0 go list -deps -f '{{with .Module}}{{if not .Main}}{{.Path}} {{.Version}} {{.Dir}}{{end}}{{end}}' .
done | sort -u)"

printf '\nThird-party licences of %s\n' "$heading"
printf '\n==== Go standard library and runtime (%s) ====\n\n' "$(go env GOVERSION)"
cat "$(go env GOROOT)/LICENSE"

printf '%s\n' "$modules" | while read -r path version dir; do
  printf '\n==== %s %s ====\n\n' "$path" "$version"
  found=0
  for file in "$dir"/LICENSE* "$dir"/LICENCE* "$dir"/COPYING* "$dir"/NOTICE*; do
    [ -f "$file" ] || continue
    cat "$file"
    found=1
  done
  # pion modules keep their texts in LICENSES/ (REUSE layout)
  for file in "$dir"/LICENSES/*; do
    [ -f "$file" ] || continue
    cat "$file"
    found=1
  done
  [ "$found" = 1 ] || { echo "notices.sh: no licence file for $path" >&2; exit 1; }
done
