"""What the songs of the library say and offer (no GTK)."""
import pytest

from ludus import songs
from ludus.auto_separation import Item
from ludus.separation import Host, Task

DESKTOP = Host("h1", "Desktop", True, "")
LAPTOP = Host("h2", "Laptop", True, "")
AWAY = Host("h1", "Desktop", False, "unreachable")
HALO = songs.Song("s1", "Halo", "Beyoncé")


def _context(**known):
    known.setdefault("hosts", [DESKTOP])
    known.setdefault("separable", frozenset({"s1"}))
    return songs.Context(**known)


def _task(state, host_id="h1", progress=40, unreachable=False, error=""):
    return {"s1": Task("s1", "Desktop", state, unreachable, progress, error, host_id)}


def _item(state, error=""):
    return {"s1": Item("s1", "Halo", "Beyoncé", state, error)}


def _kinds(actions):
    return [(action.kind, action.host_id) for action in actions]


def test_songs_are_read_without_their_media_links():
    parsed = songs.parse_songs(
        [
            {"id": "a", "title": "Halo", "artist": "Beyoncé", "hasSeparation": True,
             "audio": "/media?path=x&token=secret"},
            {"id": "b", "title": "Help", "artist": "The Beatles",
             "origin": {"hostId": "h1", "name": "Desktop"}},
            {"title": "no id"},
        ]
    )
    assert parsed == [
        songs.Song("a", "Halo", "Beyoncé", True),
        songs.Song("b", "Help", "The Beatles", False, "h1", "Desktop"),
    ]
    assert "secret" not in repr(parsed)
    with pytest.raises(ValueError):
        songs.parse_songs({"error": "no"})


def test_the_search_finds_title_and_artist_without_accents():
    listed = songs.sort_songs(
        [songs.Song("1", "Waterloo", "ABBA"), HALO, songs.Song("2", "Take On Me", "a-ha")]
    )
    assert [s.artist for s in listed] == ["a-ha", "ABBA", "Beyoncé"]
    assert songs.search(listed, "beyonce hal") == [HALO]
    assert songs.search(listed, "  ") == listed
    assert songs.search(listed, "xyz") == []


def test_a_song_that_can_be_sent_offers_every_available_host():
    text, actions = songs.describe(HALO, _context(hosts=[DESKTOP, LAPTOP]))
    assert text == "Not separated"
    assert _kinds(actions) == [("separate", "h1"), ("separate", "h2")]
    assert actions[0].label == "Separate Vocals on Desktop"


@pytest.mark.parametrize(
    "context",
    [_context(hosts=[AWAY]), _context(hosts=[]), _context(hosts=None),
     _context(separable=frozenset())],
)
def test_no_button_that_would_fail(context):
    assert songs.describe(HALO, context) == ("Not separated", [])


def test_a_separated_song_offers_nothing():
    song = songs.Song("s1", "Halo", "Beyoncé", True)
    assert songs.describe(song, _context()) == ("Vocals separated", [])


@pytest.mark.parametrize(
    "task, text, kinds",
    [
        (_task("running"), "Separating vocals on Desktop – 40 %", [("cancel", "")]),
        (_task("queued"), "Waiting for its turn", [("cancel", "")]),
        (_task("cancelling"), "Cancelling", []),
        (_task("running", unreachable=True),
         "“Desktop” does not answer. Asking again later", [("cancel", "")]),
    ],
)
def test_an_open_request_shows_its_state(task, text, kinds):
    found, actions = songs.describe(HALO, _context(tasks=task))
    assert found == text and _kinds(actions) == kinds


def test_a_failed_request_is_tried_again_on_the_same_host():
    context = _context(hosts=[LAPTOP, DESKTOP], tasks=_task("failed", error="no"))
    text, actions = songs.describe(HALO, context)
    assert text == "Separation failed: no"
    assert [(a.kind, a.host_id, a.label) for a in actions] == [("separate", "h1", "Try Again")]
    context = _context(hosts=[LAPTOP], tasks=_task("failed"))
    assert _kinds(songs.describe(HALO, context)[1]) == [("separate", "h2")]
    context = _context(hosts=[AWAY], tasks=_task("failed"))
    assert songs.describe(HALO, context)[1] == []


def test_a_queued_song_can_be_taken_out():
    text, actions = songs.describe(HALO, _context(queue=_item("waiting"), automatic=True))
    assert text == "Waiting in the queue" and _kinds(actions) == [("remove", "")]
    context = _context(queue=_item("running"), running_on="Desktop")
    text, actions = songs.describe(HALO, context)
    assert text == "Separating vocals on Desktop" and _kinds(actions) == [("remove", "")]
    # also when its request is known: taking it out cancels it
    context = _context(queue=_item("running"), tasks=_task("running"))
    assert _kinds(songs.describe(HALO, context)[1]) == [("remove", "")]


def test_a_song_the_queue_gave_up_is_tried_again_or_removed():
    failed = _item("failed", "no")
    text, actions = songs.describe(HALO, _context(queue=failed, automatic=True))
    assert text == "Failed: no"
    assert _kinds(actions) == [("retry", ""), ("remove", "")]
    # the queue is off and sends nothing: asked for directly
    assert _kinds(songs.describe(HALO, _context(queue=failed))[1]) == [
        ("separate", "h1"),
        ("remove", ""),
    ]
    assert _kinds(songs.describe(HALO, _context(queue=failed, hosts=[AWAY]))[1]) == [
        ("remove", "")
    ]


def test_a_song_of_another_host_says_where_it_is_and_can_be_downloaded():
    song = songs.Song("r1", "Help", "The Beatles", False, "h1", "Desktop")
    text, actions = songs.describe(song, _context())
    assert text == "On “Desktop”"
    assert [(a.kind, a.enabled) for a in actions] == [("download", True)]

    running = songs.Download("r1", "running", "")
    assert songs.describe(song, _context(download=running)) == (
        "On “Desktop”\nDownloading", []
    )
    other = songs.Download("r2", "running", "")
    assert songs.describe(song, _context(download=other))[1][0].enabled is False
    failed = songs.Download("r1", "error", "The other server did not answer.")
    text, actions = songs.describe(song, _context(download=failed))
    assert "Download failed: The other device did not answer" in text
    assert actions[0].enabled


def test_one_line_says_what_is_missing_only_while_a_song_lacks_stems():
    assert "“Desktop” is away" in songs.missing_text([HALO], [AWAY])
    assert songs.missing_text([HALO], [])
    assert songs.missing_text([HALO], [DESKTOP]) == ""
    assert songs.missing_text([HALO], None) == ""
    assert songs.missing_text([songs.Song("s", "t", "a", True)], []) == ""


def test_the_answers_of_the_server_are_checked():
    assert songs.parse_separable({"songIds": ["a", 1]}) == {"a"}
    remote = songs.parse_remote(
        {"revision": 3, "download": {"id": "a", "status": "error", "error": "no"}}
    )
    assert remote == songs.Remote(3, songs.Download("a", "error", "no"))
    assert songs.parse_remote({"revision": 0, "download": None}).download is None
    for parse in (songs.parse_separable, songs.parse_remote):
        with pytest.raises(ValueError):
            parse({})
