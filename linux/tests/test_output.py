from ludus.server import output


def test_redacts_the_token_line():
    assert output.redact("🔑 Security Token:  s3cret\n") == "🔑 Security Token:  [hidden]"


def test_redacts_codes_and_tokens_in_links():
    line = "👉 https://games.nexumia.de/settings/connectivity?pair=http%3A%2F%2Flocalhost%3A3000&code=abc123"
    assert output.redact(line).endswith("&code=[hidden]")
    assert "localhost" in output.redact(line)
    assert output.redact("GET /media?token=xyz&path=a") == "GET /media?token=[hidden]&path=a"


def test_redacts_the_run_token_anywhere():
    assert output.redact("auth failed for tok-1", token="tok-1") == "auth failed for [hidden]"


def test_last_error_skips_blank_lines():
    assert output.last_error(["first", "Error: boom", "  ", ""]) == "Error: boom"
    assert output.last_error([]) == ""
