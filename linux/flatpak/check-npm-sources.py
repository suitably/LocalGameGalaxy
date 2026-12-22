#!/usr/bin/env python3
"""Check that the Flatpak's npm sources still match the server's lockfile.

Compares the (URL, checksum) pairs that Linux on x86_64 or aarch64 needs
from the lockfile with the downloads in the generated sources file. Exits
with 1 and lists the differences when they are not the same. No network.

    check-npm-sources.py [server/package-lock.json linux/flatpak/server-npm-sources.json]
"""

import base64
import json
import sys
from pathlib import Path

from npm_platforms import foreign

ROOT = Path(__file__).resolve().parents[2]
LOCK = ROOT / "server" / "package-lock.json"
SOURCES = ROOT / "linux" / "flatpak" / "server-npm-sources.json"

# flatpak-builder's names for the architectures the app is built for.
ARCHES = {"x86_64", "aarch64"}
CHECKSUMS = ("sha512", "sha384", "sha256", "sha1")

REGENERATE = """\
Regenerate the sources (linux/README.md, "Flatpak"), from the repository root:
  flatpak-node-generator npm server/package-lock.json -o linux/flatpak/server-npm-sources.json
  python3 linux/flatpak/trim-npm-sources.py server/package-lock.json linux/flatpak/server-npm-sources.json"""


def checksum(integrity: str) -> str:
    """A lockfile "integrity" value (algorithm-base64) as algorithm:hex."""
    if not integrity:
        return "none"
    algorithm, digest = integrity.split()[0].split("-", 1)
    return f"{algorithm}:{base64.b64decode(digest).hex()}"


def needed(lock: dict) -> dict:
    """The downloads the lockfile needs: (URL, checksum) to lockfile path."""
    return {
        (package["resolved"], checksum(package.get("integrity", ""))): path
        for path, package in lock["packages"].items()
        if "resolved" in package and not foreign(package)
    }


def listed(sources: list) -> set:
    """The (URL, checksum) downloads of the sources flatpak-builder fetches for us.

    Inline entries (npm's cache index) and commands download nothing. The
    generator also lists esbuild binaries for other architectures; their
    "only-arches" keeps them out of our builds.
    """
    return {
        (source["url"], next((f"{name}:{source[name]}" for name in CHECKSUMS if name in source), "none"))
        for source in sources
        if source.get("type") in ("file", "archive")
        and ARCHES & set(source.get("only-arches", ARCHES))
    }


def differences(lock: dict, sources: list) -> list:
    """One line for every download that only one of the two files has."""
    wanted = needed(lock)
    have = listed(sources)
    lines = []
    for url, digest in sorted(wanted.keys() - have):
        package = lock["packages"][wanted[url, digest]]
        name = wanted[url, digest].rsplit("node_modules/", 1)[-1]
        lines.append(f"missing: {name}@{package.get('version', '?')} {url} {digest[:23]}")
    lines.extend(f"extra: {url} {digest[:23]}" for url, digest in sorted(have - wanted.keys()))
    return lines


def main(lock_path: str = str(LOCK), sources_path: str = str(SOURCES)) -> int:
    with open(lock_path, encoding="utf-8") as handle:
        lock = json.load(handle)
    with open(sources_path, encoding="utf-8") as handle:
        sources = json.load(handle)
    lines = differences(lock, sources)
    if not lines:
        print(f"npm sources match the lockfile ({len(needed(lock))} packages)")
        return 0
    print("\n".join(lines), file=sys.stderr)
    print(f"\n{sources_path} does not match {lock_path}.\n{REGENERATE}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:3]))
