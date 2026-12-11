from ludus.server import links


def test_pairing_url_matches_the_server_format():
    # server/src/core/pairing.ts, buildPairingUrl
    assert links.pairing_url("https://games.nexumia.de/", 3000, "abc") == (
        "https://games.nexumia.de/settings/connectivity?pair=http%3A%2F%2Flocalhost%3A3000&code=abc"
    )


def test_lan_url_is_empty_when_offline():
    assert links.lan_url(3000, address="") == ""
    assert links.lan_url(3000, address="192.168.1.7") == "http://192.168.1.7:3000"
