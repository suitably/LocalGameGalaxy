"""The Flatpak's offline Go sources must follow listener/go.sum."""

import importlib.util
import json
from pathlib import Path

LINUX = Path(__file__).resolve().parents[1]


def load_generator():
    path = LINUX / "flatpak" / "generate-listener-go-sources.py"
    spec = importlib.util.spec_from_file_location("listener_go_sources", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_listener_go_sources_match_go_sum():
    generator = load_generator()
    go_sum = (LINUX.parent / "listener" / "go.sum").read_text(encoding="utf-8")
    sources = json.loads(
        (LINUX / "flatpak" / "listener-go-sources.json").read_text(encoding="utf-8")
    )
    expected = [generator.source(p, "")["url"] for p in generator.proxy_files(go_sum)]
    assert [s["url"] for s in sources] == expected, "regenerate (linux/README.md)"


def test_proxy_paths_escape_uppercase():
    generator = load_generator()
    go_sum = "github.com/Azure/x v1.0.0 h1:a=\ngithub.com/Azure/x v1.0.0/go.mod h1:b=\n"
    assert generator.proxy_files(go_sum) == [
        "github.com/!azure/x/@v/v1.0.0.mod",
        "github.com/!azure/x/@v/v1.0.0.zip",
    ]
