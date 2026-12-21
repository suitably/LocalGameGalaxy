import pytest

from ludus.server import command


def _entry(tmp_path):
    tmp_path.mkdir(parents=True, exist_ok=True)
    entry = tmp_path / "index.js"
    entry.write_text("")
    return entry


def test_build_sets_the_server_environment(tmp_path):
    entry = _entry(tmp_path)
    environ = {"LUDUS_NODE": "/usr/bin/node", "LUDUS_SERVER_ENTRY": str(entry)}
    launch = command.build(tmp_path / "data", tmp_path / "music", port=3456, environ=environ)
    assert launch.argv == ["/usr/bin/node", str(entry)]
    assert launch.cwd == tmp_path / "data"
    assert launch.env["PORT"] == "3456"
    assert launch.env["CONFIG_PATH"] == str(tmp_path / "data" / "config.json")
    assert launch.env["MUSIC_DIR"] == str(tmp_path / "music")
    assert launch.env["NO_BROWSER"] == "true"
    assert launch.env["SECURITY_TOKEN"] == launch.token


def test_every_run_gets_a_new_token_that_repr_hides(tmp_path):
    environ = {"LUDUS_NODE": "node", "LUDUS_SERVER_ENTRY": str(_entry(tmp_path))}
    first = command.build(tmp_path, tmp_path, environ=environ)
    second = command.build(tmp_path, tmp_path, environ=environ)
    assert first.token != second.token and len(first.token) >= 32
    assert first.token not in repr(first).replace(repr(first.env), "")


def test_installed_entry_is_used_when_no_override(tmp_path):
    entry = _entry(tmp_path)
    assert command.find_entry(str(entry), environ={}) == entry


def test_missing_node_is_reported(tmp_path):
    environ = {"PATH": str(tmp_path), "LUDUS_SERVER_ENTRY": str(_entry(tmp_path))}
    with pytest.raises(command.ServerNotFound) as error:
        command.build(tmp_path, tmp_path, environ=environ)
    assert error.value.kind == "node"


def test_missing_entry_is_reported(tmp_path, monkeypatch):
    monkeypatch.setattr(command, "_SOURCE_TREE_ENTRY", tmp_path / "none.js")
    with pytest.raises(command.ServerNotFound) as error:
        command.find_entry("", environ={})
    assert error.value.kind == "entry"


def _listener(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("")
    path.chmod(0o755)
    return path


def test_listener_next_to_the_server_is_passed_to_it(tmp_path, monkeypatch):
    monkeypatch.setattr(command, "_SOURCE_TREE_LISTENER", tmp_path / "none")
    entry = _entry(tmp_path)
    listener = _listener(tmp_path / "nexumia-listener")
    environ = {"LUDUS_NODE": "node", "LUDUS_SERVER_ENTRY": str(entry), "PATH": ""}
    launch = command.build(tmp_path / "data", tmp_path / "music", environ=environ)
    assert launch.env["ROOM_LISTENER_BIN"] == str(listener)
    assert launch.env["ROOM_LISTENER_DIR"] == str(tmp_path / "data" / "room-listener")


def test_listener_override_and_path_lookup(tmp_path, monkeypatch):
    monkeypatch.setattr(command, "_SOURCE_TREE_LISTENER", tmp_path / "none")
    entry = _entry(tmp_path / "server")
    on_path = _listener(tmp_path / "bin" / "nexumia-listener")
    override = _listener(tmp_path / "other" / "listener")
    assert command.find_listener(entry, {"PATH": str(tmp_path / "bin")}) == on_path
    environ = {"PATH": str(tmp_path / "bin"), "LUDUS_LISTENER": str(override)}
    assert command.find_listener(entry, environ) == override


def test_without_a_listener_the_server_runs_as_before(tmp_path, monkeypatch):
    monkeypatch.setattr(command, "_SOURCE_TREE_LISTENER", tmp_path / "none")
    not_executable = tmp_path / "nexumia-listener"
    not_executable.write_text("")
    not_executable.chmod(0o644)
    environ = {"LUDUS_NODE": "node", "LUDUS_SERVER_ENTRY": str(_entry(tmp_path)), "PATH": ""}
    launch = command.build(tmp_path, tmp_path, environ=environ)
    assert "ROOM_LISTENER_BIN" not in launch.env
