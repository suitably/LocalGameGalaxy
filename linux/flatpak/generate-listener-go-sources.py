#!/usr/bin/env python3
"""Write the Flatpak sources of the room listener's Go modules.

The sandboxed build has no network. Every module of listener/go.sum becomes
two file sources (.mod and .zip from the Go module proxy) laid out as a proxy
on disk, which the build reads with GOPROXY=file://... . Go still checks each
module against go.sum.

    generate-listener-go-sources.py listener/go.sum linux/flatpak/listener-go-sources.json
"""

import hashlib
import json
import re
import sys
import urllib.request

PROXY = "https://proxy.golang.org"
# Where the manifest points GOPROXY, relative to the module's build directory.
DEST = "go-proxy"


def escape(text: str) -> str:
    """The proxy protocol writes an uppercase letter as "!" and lowercase."""
    return re.sub("[A-Z]", lambda m: "!" + m.group().lower(), text)


def proxy_files(go_sum: str) -> list[str]:
    """The proxy paths the build asks for, one per go.sum line."""
    paths = set()
    for line in go_sum.splitlines():
        if not line.strip():
            continue
        module, version, _hash = line.split()
        version, _, mod_only = version.partition("/")
        suffix = "mod" if mod_only else "zip"
        paths.add(f"{escape(module)}/@v/{escape(version)}.{suffix}")
    return sorted(paths)


def source(path: str, sha256: str) -> dict:
    directory, _, name = path.rpartition("/")
    return {
        "type": "file",
        "url": f"{PROXY}/{path}",
        "sha256": sha256,
        "dest": f"{DEST}/{directory}",
        "dest-filename": name,
    }


def main(sum_path: str, sources_path: str) -> None:
    with open(sum_path, encoding="utf-8") as handle:
        paths = proxy_files(handle.read())
    sources = []
    for path in paths:
        with urllib.request.urlopen(f"{PROXY}/{path}", timeout=60) as response:
            sources.append(source(path, hashlib.sha256(response.read()).hexdigest()))
    with open(sources_path, "w", encoding="utf-8") as handle:
        json.dump(sources, handle, indent=4)
        handle.write("\n")
    print(f"{len(sources)} sources written")


if __name__ == "__main__":
    main(*sys.argv[1:3])
