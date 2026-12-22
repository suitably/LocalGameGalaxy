#!/bin/sh
# Copies the licence files of Go and of every module linked into the binary
# into the bundle and lists the modules. Run in the module's directory.
# Usage: collect-go-licences.sh <destination>
set -eu
dest=$1
install -Dm644 "$(go env GOROOT)/LICENSE" "$dest/go/LICENSE"
list=$(mktemp)
go list -deps -f '{{with .Module}}{{if not .Main}}{{.Path}} {{.Version}} {{.Dir}}{{end}}{{end}}' . |
  sort -u > "$list"
while read -r path version dir; do
  found=0
  for file in "$dir"/LICEN[CS]E* "$dir"/COPYING* "$dir"/NOTICE*; do
    [ -f "$file" ] || continue
    install -Dm644 "$file" "$dest/$path/${file##*/}"
    found=1
  done
  [ "$found" = 1 ] || { echo "no licence file in $path $version" >&2; exit 1; }
  echo "$path $version"
done < "$list" > "$dest/MODULES.txt"
rm -f "$list"
