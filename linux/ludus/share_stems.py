"""Separated versions of songs this phone has: what the server answers and
how the page lists it. No GTK here. The web app's counterpart is
src/lib/companion/stemOfferLogic.ts."""
import math
from dataclasses import dataclass

from ludus.i18n import _


@dataclass(frozen=True)
class StemOffer:
    """A song without separated tracks here that the other host has with
    them. `same` says they were made from the recording on this phone."""

    song_id: str
    title: str
    artist: str
    same: bool
    size: int

    @property
    def key(self):
        return ("song", self.song_id)

    @property
    def name(self):
        return " – ".join(part for part in (self.artist, self.title) if part) or _("Unknown Song")


@dataclass(frozen=True)
class StemOffers:
    """`checking` while the server still compares `total` songs."""

    checking: bool = False
    total: int = 0
    checked: int = 0
    failed: int = 0
    offers: tuple = ()


def _count(body, key):
    value = body.get(key)
    if isinstance(value, (int, float)) and math.isfinite(value) and value > 0:
        return int(value)
    return 0


def parse_stem_offers(body):
    """GET /api/share/pull/stems."""
    if not isinstance(body, dict) or not isinstance(body.get("offers"), list):
        raise ValueError("The server sent no list")
    return StemOffers(
        checking=body.get("checking") is True,
        total=_count(body, "total"),
        checked=_count(body, "checked"),
        failed=_count(body, "failed"),
        offers=tuple(
            StemOffer(
                song_id=item["id"],
                title=str(item.get("title") or ""),
                artist=str(item.get("artist") or ""),
                same=item.get("recording") == "same",
                size=_count(item, "bytes"),
            )
            for item in body["offers"]
            if isinstance(item, dict)
            and isinstance(item.get("id"), str)
            and item.get("recording") in ("same", "different")
        ),
    )


def split(offers):
    """The offers with the same recording and those with another, by name."""
    ordered = sorted(offers, key=lambda offer: offer.name.casefold())
    return (
        [offer for offer in ordered if offer.same],
        [offer for offer in ordered if not offer.same],
    )
