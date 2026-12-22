#!/usr/bin/env python3
"""Drop the packages of other platforms from the generated npm sources.

flatpak-node-generator lists every package of the lockfile, including the
optional ones npm installs on one platform only (the native builds of
TypeScript and esbuild for Windows, macOS, the BSDs, ...). npm never asks
for those on Linux, but as sources they made the app's source bundle about
300 MB. Only what Linux on x86_64 or aarch64 can install stays.

    trim-npm-sources.py server/package-lock.json linux/flatpak/server-npm-sources.json
"""

import json
import sys

from npm_platforms import foreign


def main(lock_path: str, sources_path: str) -> None:
    with open(lock_path, encoding="utf-8") as handle:
        packages = json.load(handle)["packages"]
    skipped = {p["resolved"] for p in packages.values() if foreign(p) and "resolved" in p}
    with open(sources_path, encoding="utf-8") as handle:
        sources = json.load(handle)
    kept = [s for s in sources if s.get("type") != "file" or s.get("url") not in skipped]
    with open(sources_path, "w", encoding="utf-8") as handle:
        json.dump(kept, handle, indent=4)
        handle.write("\n")
    print(f"{len(sources) - len(kept)} packages of other platforms dropped, {len(kept)} sources kept")


if __name__ == "__main__":
    main(*sys.argv[1:3])
