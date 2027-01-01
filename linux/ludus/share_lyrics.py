"""Songs this phone has with the same recording and other lyrics on the
other host: what the server answers and how a row says it. No GTK here. The
web app's counterpart is src/lib/companion/lyricsOfferLogic.ts."""
import math
from dataclasses import dataclass

from gi.repository import GLib

from ludus.i18n import _


@dataclass(frozen=True)
class LyricsOffer:
    """`*_changed` is when that side's `.txt` was written (milliseconds
    since 1970), `*_ai` the host that AI-synced it, else ""."""

    song_id: str
    theirs_changed: float = 0
    theirs_ai: str = ""
    ours_changed: float = 0
    ours_ai: str = ""

    @property
    def key(self):
        return ("song", self.song_id)


@dataclass(frozen=True)
class LyricsOffers:
    """`checking` while the server still compares `total` songs."""

    checking: bool = False
    total: int = 0
    checked: int = 0
    failed: int = 0
    offers: tuple = ()

    @property
    def by_key(self):
        return {offer.key: offer for offer in self.offers}


def _number(value):
    if isinstance(value, (int, float)) and math.isfinite(value) and value > 0:
        return value
    return 0


def _side(value):
    value = value if isinstance(value, dict) else {}
    device = value.get("aiSync")
    return _number(value.get("changedAt")), device if isinstance(device, str) else ""


def parse_lyrics_offers(body):
    """GET /api/share/pull/lyrics."""
    if not isinstance(body, dict) or not isinstance(body.get("offers"), list):
        raise ValueError("The server sent no list")
    offers = []
    for item in body["offers"]:
        if isinstance(item, dict) and isinstance(item.get("id"), str):
            offers.append(
                LyricsOffer(item["id"], *_side(item.get("theirs")), *_side(item.get("ours")))
            )
    return LyricsOffers(
        checking=body.get("checking") is True,
        total=int(_number(body.get("total"))),
        checked=int(_number(body.get("checked"))),
        failed=int(_number(body.get("failed"))),
        offers=tuple(offers),
    )


def ai_synced_only(offers):
    """AI-synced there and not here: what the button for all takes."""
    return [offer for offer in offers if offer.theirs_ai and not offer.ours_ai]


def changed_text(milliseconds):
    if not milliseconds:
        return "–"
    date = GLib.DateTime.new_from_unix_local(int(milliseconds / 1000))
    return date.format("%x %H:%M") if date else "–"


def details(offer):
    """The lines a song's row adds about both lyrics."""
    lines = []
    if offer.theirs_ai:
        lines.append(_("AI-synced on {device}").format(device=offer.theirs_ai))
    if offer.ours_ai:
        lines.append(_("Yours: AI-synced on {device}").format(device=offer.ours_ai))
    lines.append(
        _("Lyrics file changed: theirs {theirs}, yours {ours}").format(
            theirs=changed_text(offer.theirs_changed), ours=changed_text(offer.ours_changed)
        )
    )
    return "\n".join(lines)
