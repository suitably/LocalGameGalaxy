"""linux/flatpak/check-npm-sources.py with small stand-ins for both files."""

import base64
import importlib.util
import json
import sys
from pathlib import Path

FLATPAK = Path(__file__).resolve().parents[1] / "flatpak"


def load_check():
    # The script imports its neighbour npm_platforms, as when run by path.
    sys.path.insert(0, str(FLATPAK))
    try:
        spec = importlib.util.spec_from_file_location("check_npm_sources", FLATPAK / "check-npm-sources.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
    finally:
        sys.path.remove(str(FLATPAK))
    return module


check = load_check()


def url(name, version):
    return f"https://registry.npmjs.org/{name}/-/{name.split('/')[-1]}-{version}.tgz"


def package(name, version, **extra):
    digest = base64.b64encode(f"{name}@{version}".encode()).decode()
    return {"version": version, "resolved": url(name, version), "integrity": f"sha512-{digest}", **extra}


def source(name, version, kind="file", **extra):
    return {"type": kind, "url": url(name, version), "sha512": f"{name}@{version}".encode().hex(), **extra}


def lockfile(**versions):
    packages = {"": {"name": "server"}}
    for name, version in versions.items():
        packages[f"node_modules/{name}"] = package(name, version)
    return {"packages": packages}


SOURCES = [
    source("hono", "1.0.0"),
    source("ws", "8.0.0", kind="archive", **{"only-arches": ["x86_64"]}),
    {"type": "inline", "contents": "index", "dest": "flatpak-node"},
    {"type": "shell", "commands": ["true"]},
]


def run(tmp_path, lock, sources):
    lock_path = tmp_path / "package-lock.json"
    sources_path = tmp_path / "sources.json"
    lock_path.write_text(json.dumps(lock))
    sources_path.write_text(json.dumps(sources))
    return check.main(str(lock_path), str(sources_path))


def test_matching_pair_passes(tmp_path):
    assert run(tmp_path, lockfile(hono="1.0.0", ws="8.0.0"), SOURCES) == 0


def test_bumped_version_fails_and_names_the_package(tmp_path, capsys):
    assert run(tmp_path, lockfile(hono="1.1.0", ws="8.0.0"), SOURCES) == 1
    errors = capsys.readouterr().err
    assert "missing: hono@1.1.0" in errors
    assert f"extra: {url('hono', '1.0.0')}" in errors
    assert "trim-npm-sources.py" in errors


def test_changed_checksum_fails():
    changed = [{**SOURCES[0], "sha512": "00"}, *SOURCES[1:]]
    lines = check.differences(lockfile(hono="1.0.0", ws="8.0.0"), changed)
    assert [line.split()[0] for line in lines] == ["missing:", "extra:"]


def test_foreign_platform_packages_are_ignored():
    lock = lockfile(hono="1.0.0", ws="8.0.0")
    lock["packages"]["node_modules/@x/win32"] = package("@x/win32", "1.0.0", os=["win32"])
    lock["packages"]["node_modules/@x/linux-arm"] = package("@x/linux-arm", "1.0.0", os=["linux"], cpu=["arm"])
    arm = source("@x/linux-arm", "1.0.0", kind="archive", **{"only-arches": ["arm"]})
    assert check.differences(lock, [*SOURCES, arm]) == []


def test_untrimmed_foreign_source_is_extra():
    lines = check.differences(lockfile(hono="1.0.0", ws="8.0.0"), [*SOURCES, source("@x/win32", "1.0.0")])
    assert lines and lines[0].startswith(f"extra: {url('@x/win32', '1.0.0')}")
