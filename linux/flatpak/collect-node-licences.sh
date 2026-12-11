#!/bin/sh
# Copies the licence files of the server's production node_modules into
# the bundle and lists every package with the licence its package.json
# names (some packages ship no licence file).
# Usage: collect-node-licences.sh <node_modules> <destination>
set -eu
modules=$1
dest=$2
find "$modules" -maxdepth 3 -type f \
  \( -iname 'licen[cs]e*' -o -iname 'copying*' -o -iname 'notice*' \) |
  while read -r file; do
    install -Dm644 "$file" "$dest/${file#"$modules"/}"
  done
node -e '
const fs = require("fs"), path = require("path");
const root = process.argv[1], rows = [];
const visit = (dir) => {
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith(".")) continue;
    const full = path.join(dir, name);
    if (name.startsWith("@")) { visit(full); continue; }
    const manifest = path.join(full, "package.json");
    if (!fs.existsSync(manifest)) continue;
    const pkg = JSON.parse(fs.readFileSync(manifest, "utf8"));
    rows.push(`${pkg.name}@${pkg.version}: ${pkg.license || "see package"}`);
  }
};
visit(root);
console.log(rows.sort().join("\n"));
' "$modules" > "$dest/PACKAGES.txt"
