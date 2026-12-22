"""The client's download list against tests/fake_server.py."""
import io
import os
import subprocess
import sys
import time
import urllib.error
from pathlib import Path

import pytest
from test_supervisor import FAKE, free_port

from ludus.server import client

TOKEN = "s3cret-token"


@pytest.fixture(scope="module")
def port():
    number = free_port()
    env = {**os.environ, "PORT": str(number), "SECURITY_TOKEN": TOKEN}
    env.pop("FAKE_MODE", None)
    server = subprocess.Popen(
        [sys.executable, str(FAKE)], env=env, stdout=subprocess.DEVNULL
    )
    for _ in range(200):
        if client.healthy(number, timeout=1):
            break
        time.sleep(0.05)
    yield number
    server.kill()
    server.wait()


def test_jobs_are_parsed_without_the_log(port):
    first, second = client.download_jobs(port, TOKEN)
    assert first == client.Job("a1", "Queen", "Bohemian Rhapsody", "running", 55.0, "")
    assert (second.job_id, second.status, second.progress) == ("b2", "pending", 0.0)
    assert not hasattr(first, "log")


def test_a_wrong_token_is_an_error(port):
    with pytest.raises(urllib.error.HTTPError) as raised:
        client.download_jobs(port, "wrong")
    assert raised.value.code == 401


def answer(monkeypatch, body):
    monkeypatch.setattr(client._opener, "open", lambda *_, **__: io.BytesIO(body))


@pytest.mark.parametrize("body", [b'{"jobs": []}', b"[1]", b"not json"])
def test_a_malformed_body_is_a_value_error(monkeypatch, body):
    answer(monkeypatch, body)
    with pytest.raises(ValueError):
        client.download_jobs(1, TOKEN)


def test_odd_fields_are_made_safe_and_errors_redacted(monkeypatch):
    body = f'[{{"progress": "x", "error": "bad token {TOKEN}", "extra": 1}}]'
    answer(monkeypatch, body.encode())
    [job] = client.download_jobs(1, TOKEN)
    assert job == client.Job("", "", "", "", 0.0, "bad token [hidden]")
