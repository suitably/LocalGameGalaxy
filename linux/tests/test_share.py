"""Library sharing: the logic and the calls, without GTK widgets."""
import unicodedata

import pytest
from test_supervisor import make_supervisor, run_until

from ludus import share, share_devices, share_errors, share_found
from ludus.server import share_client
from ludus.server.supervisor import State

ITEMS = share.parse_manifest(
    {
        "items": [
            {"kind": "song", "id": "a", "title": "Halo", "creator": "Beyoncé", "bytes": 10},
            {"kind": "tabletop", "id": "b", "title": "Chess", "creator": None, "bytes": 5},
            {"kind": "video", "id": "c", "title": "unknown kind"},
        ]
    }
)


def _job(status, done=0, total=100):
    return share.CopyItem("song", "a", "", status, done, total, "")


def test_the_code_is_grouped_and_typed_back_with_spaces():
    assert share.group_code("abcdef1234") == "abcd ef12 34"
    assert share.normalize_code(" ABCD ef12\t34 ") == "abcdef1234"


def test_remaining_minutes_round_up_and_never_go_negative():
    assert share.minutes_left(61_000, 0) == 2
    assert share.minutes_left(0, 61_000) == 0


def test_a_server_without_a_network_names_itself():
    assert share.is_own_device_only("localhost:3000")
    assert share.is_own_device_only("127.0.0.1:3000")
    assert not share.is_own_device_only("192.168.1.20:3000")


def test_unknown_kinds_are_left_out_and_an_unreadable_list_is_an_error():
    assert [item.item_id for item in ITEMS] == ["a", "b"]
    with pytest.raises(ValueError):
        share.parse_manifest({"items": "none"})
    with pytest.raises(ValueError):
        share.parse_pull_status([])


def test_the_search_ignores_case_and_accents():
    assert [i.item_id for i in share.filter_items(ITEMS, "beyonce HALO")] == ["a"]
    assert len(share.filter_items(ITEMS, "  ")) == 2


# The same songs and queries as src/lib/utils/searchText.fixture.ts.
ACCENT_SONGS = {
    "halo": ("Halo", "Beyoncé"),
    "ace": ("Ace of Spades", "Motörhead"),
    "men": tuple(unicodedata.normalize("NFD", text) for text in ("Männer", "Herbert Grönemeyer")),
    "eple": ("Eple", "Røyksopp"),
    "strasse": ("Auf der Straße", "Die Toten"),
    "aenema": ("Ænema", "Tool"),
    "coeur": ("Comme des enfants", "Cœur de pirate"),
    "lzy": ("Łzy", "Đorđe"),
}


@pytest.mark.parametrize(
    ("query", "found"),
    [
        ("Beyoncé", "halo"),
        ("Beyonce", "halo"),
        ("Motorhead", "ace"),
        ("Männer", "men"),
        ("Royksopp", "eple"),
        ("RØYKSOPP", "eple"),
        ("Strasse", "strasse"),
        ("STRAẞE", "strasse"),
        ("Aenema", "aenema"),
        ("Coeur", "coeur"),
        ("Lzy", "lzy"),
        ("Dorde", "lzy"),
        # An accent on top of such a letter: U+01FE is Ø with an acute.
        ("R\u01feyksopp", "eple"),
    ],
)
def test_the_search_finds_letters_without_their_signs(query, found):
    songs = share.parse_manifest(
        {
            "items": [
                {"kind": "song", "id": key, "title": title, "creator": creator, "bytes": 1}
                for key, (title, creator) in ACCENT_SONGS.items()
            ]
        }
    )
    assert [item.item_id for item in share.filter_items(songs, query)] == [found]


def test_select_all_chooses_the_listed_and_then_none_of_them():
    other = ("song", "elsewhere")
    all_listed = share.toggle_all(frozenset({other}), ITEMS)
    assert share.selection(ITEMS, all_listed) == (list(ITEMS), 15)
    assert share.toggle_all(all_listed, ITEMS) == {other}


def test_progress_counts_ended_items_as_complete():
    running = share.progress([_job("done"), _job("running", done=50)])
    assert (running.fraction, running.finished) == (0.75, False)
    ended = share.progress([_job("error"), _job("cancelled")])
    assert (ended.fraction, ended.finished) == (1.0, True)
    assert share.summary_text(ended.counts) == "1 failed, 1 cancelled"


def test_an_item_that_differs_has_ended_and_names_the_files():
    job = {"kind": "song", "id": "a", "status": "differs", "bytesTotal": 9}
    body = {"connected": True, "items": [{**job, "differs": ["a.txt", 5]}, job]}
    items = share.parse_pull_status(body).items
    assert [item.differs for item in items] == [("a.txt",), ()]
    ended = share.progress(items)
    assert (ended.fraction, ended.finished) == (1.0, True)
    assert share.summary_text(ended.counts) == "2 different"
    assert share.status_label("differs") == "Differs"


def test_server_errors_become_plain_words_and_unknown_ones_stay():
    assert share_errors.plain("The share has ended or the code was wrong.").startswith(
        "The code is wrong"
    )
    assert share_errors.plain('"a & b.mp3" arrived damaged (size or hash differs).') == (
        "“a & b.mp3” arrived damaged"
    )
    assert share_errors.plain("") == "The server on this phone did not answer"
    assert share_errors.plain("Something new") == "Something new"


def test_the_calls_reach_the_server_and_carry_its_reason(tmp_path):
    supervisor = make_supervisor(tmp_path)
    try:
        supervisor.start()
        run_until(supervisor, {State.RUNNING, State.FAILED})
        port, token = supervisor.launch.port, supervisor.launch.token

        assert not share_client.share_status(port, token).active
        opened = share_client.open_share(port, token)
        assert opened.code and share_client.share_status(port, token).code_pending
        share_client.close_share(port, token)
        assert not share_client.share_status(port, token).active

        with pytest.raises(share_client.ShareError, match="code was wrong"):
            share_client.connect(port, token, "192.168.1.30:3000", "nope")
        assert share_client.connect(port, token, "192.168.1.30:3000", "c0de").connected
        assert len(share_client.manifest(port, token)) == 2
        assert share_client.start(port, token, [("song", "s1")]).running
        assert share_client.cancel(port, token).items[0].status == "cancelled"
        assert not share_client.disconnect(port, token).connected

        with pytest.raises(share_client.ShareError) as refused:
            share_client.pull_status(port, "wrong")
        assert "wrong" not in str(refused.value)
    finally:
        supervisor.stop_now()


def test_remembered_devices_are_listed_removed_and_connected(tmp_path):
    supervisor = make_supervisor(tmp_path)
    try:
        supervisor.start()
        run_until(supervisor, {State.RUNNING, State.FAILED})
        port, token = supervisor.launch.port, supervisor.launch.token

        share_client.open_share(port, token, remember=True)
        status, devices, _found = share_client.give_overview(port, token)
        assert status.remember
        assert [(d.name, d.last_used_at) for d in devices] == [("Laptop", 0)]
        assert share_client.revoke_grant(port, token, "g1") == ()

        _status, hosts, _found = share_client.take_overview(port, token)
        assert hosts[0].url == "http://192.168.1.30:3000"
        assert share_client.connect_remembered(port, token, "h1", "").connected
        assert share_client.forget_host(port, token, "h1") == ()
    finally:
        supervisor.stop_now()


def test_a_list_without_devices_is_an_error_and_broken_entries_are_left_out():
    with pytest.raises(ValueError):
        share_devices.parse_grants({})
    assert share_devices.parse_hosts({"hosts": [None, {"name": "x"}]}) == ()


def test_no_answer_is_an_error_without_a_server_text():
    with pytest.raises(share_client.ShareError) as error:
        share_client.share_status(1, "token")
    assert str(error.value) == ""


def test_the_state_of_a_pairing_is_read_with_each_device():
    link = {"state": "pending", "check": "AAAA-BBBB-CCCC"}
    grants = share_devices.parse_grants(
        {
            "grants": [
                {"id": "a", "link": link},
                {"id": "b", "link": {"state": "confirmed"}},
                {"id": "c", "link": {"state": "none"}},
                {"id": "d", "link": {"state": "pending"}},
                {"id": "e"},
            ]
        }
    )
    assert [(g.link, g.check) for g in grants] == [
        ("pending", "AAAA-BBBB-CCCC"),
        ("confirmed", ""),
        ("none", ""),
        ("", ""),
        ("", ""),
    ]


def test_separated_versions_are_read_and_split_by_recording():
    from ludus import share_stems

    body = {"checking": True, "total": 3, "checked": 2, "failed": -1, "offers": [
        {"id": "b", "title": "B", "artist": "", "recording": "same", "bytes": 5},
        {"id": "a", "title": "A", "artist": "Band", "recording": "different", "bytes": 7},
        {"id": "x", "recording": "unknown"},
        {"title": "no id", "recording": "same"},
    ]}
    state = share_stems.parse_stem_offers(body)
    assert (state.checking, state.total, state.checked, state.failed) == (True, 3, 2, 0)
    same, different = share_stems.split(state.offers)
    assert [offer.name for offer in same] == ["B"]
    assert [offer.name for offer in different] == ["Band – A"]
    with pytest.raises(ValueError):
        share_stems.parse_stem_offers({})


def test_found_hosts_are_read_with_limits():
    body = {
        "available": True,
        "canAnnounce": True,
        "announce": False,
        "hosts": [
            {"name": "PC", "address": "192.168.1.5:3000", "paired": True},
            {"name": "x" * 61, "address": "192.168.1.6:3000"},
            {"name": "two\nlines", "address": "192.168.1.7:3000"},
            {"name": "PC"},
            "nonsense",
        ],
    }
    network = share_found.parse_network(body)
    assert network.hosts == (share_found.FoundHost("PC", "192.168.1.5:3000", True),)
    assert network.available and network.can_announce and not network.announce
    with pytest.raises(ValueError):
        share_found.parse_network({})


def test_lyrics_offers():
    from ludus import share_lyrics

    side = {"changedAt": 0, "aiSync": None}
    state = share_lyrics.parse_lyrics_offers({
        "checking": True, "total": 2, "checked": 1,
        "offers": [
            {"id": "a", "theirs": {"changedAt": 1000, "aiSync": "PC"}, "ours": side},
            {"id": "b", "theirs": {"aiSync": "PC"}, "ours": {"aiSync": "Phone"}},
            {"theirs": side},
        ],
    })
    assert [offer.song_id for offer in state.offers] == ["a", "b"]
    assert [offer.song_id for offer in share_lyrics.ai_synced_only(state.offers)] == ["a"]
    assert share_lyrics.details(state.offers[0]).startswith("AI-synced on PC\n")
    assert share_lyrics.changed_text(0) == "–"
    with pytest.raises(ValueError):
        share_lyrics.parse_lyrics_offers({})
