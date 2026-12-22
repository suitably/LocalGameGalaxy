"""The installed app holds only what meson.build lists, and the other tests
import from the source tree, so a module missing there would go unnoticed."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_every_module_is_installed():
    listed = (ROOT / "meson.build").read_text()
    modules = [
        path.relative_to(ROOT).as_posix()
        for path in (ROOT / "ludus").rglob("*.py")
        if path.name != "config.py"  # generated from config.py.in
    ]
    assert not [name for name in modules if f"'{name}'" not in listed]
