"""The server's English sharing errors in plain words. The messages come
from server/src/plugins/share/{pullClient,pairedShare,pullManager,
pullPlan,stemPull}.ts; an unknown one is shown as it is."""
import re

from ludus.i18n import N_, _

_KNOWN = {
    "The stems are too large to copy.": N_("The separated tracks are too large to copy"),
    "That is not a server address.": N_("That is not an address"),
    "The server address could not be found.": N_("No device was found at that address"),
    "Library sharing works only with a server on the local network.": N_(
        "The other device must be in the same local network"
    ),
    "The other server did not answer.": N_(
        "The other device did not answer. Check the address and that both are in the same network"
    ),
    "The share has ended or the code was wrong.": N_(
        "The code is wrong, or sharing has ended on the other device"
    ),
    "Too many attempts. Try again in a minute.": N_("Too many attempts. Try again in a minute"),
    "Not connected to a shared library.": N_("The connection has ended. Connect again"),
    "A download is running.": N_("A copy is already running"),
    "The song is not available from another device right now.": N_(
        "The other device does not offer this song right now"
    ),
    "Nothing chosen that the other server shares.": N_(
        "The chosen items are not shared any more"
    ),
    "This server has no library folder for songs yet.": N_("There is no song folder yet"),
    "The other server sent an unreadable answer.": N_(
        "The other device sent an answer that could not be read"
    ),
    "The other server sent an unreadable item.": N_(
        "The other device sent an answer that could not be read"
    ),
    "The other host has no separated tracks for this song.": N_(
        "The other device has no separated tracks for this song any more"
    ),
    "The song was changed here meanwhile.": N_("This song was changed here meanwhile"),
    "The copy failed.": N_("The copy failed. The server log may say why"),
    "Another device answers at this address.": N_(
        "Another device answers at this address. Enter the new address above"
    ),
    "The other device no longer remembers this one.": N_(
        "The other device no longer remembers this one. Connect with a code"
    ),
    "Pair this device again for the encrypted connection.": N_(
        "Pair the other device again for the encrypted connection"
    ),
    "Compare the check code and confirm it on this device first.": N_(
        "Compare the check code and confirm it on this device first"
    ),
    "Confirm the check code on the other device first.": N_(
        "Confirm the check code on the other device first"
    ),
    "The other device cannot be reached.": N_("The other device is away"),
    "This device is not remembered.": N_("This device is not remembered any more"),
    "Device not found": N_("This device was removed already"),
    "This check code is no longer waiting. Pair the device again.": N_(
        "This check code has expired. Pair the device again"
    ),
    "This device may not ask for vocal separation here. Its owner can allow it under "
    '"My devices".': N_("The other device does not allow this phone to separate vocals there"),
    "The other device is busy: try again later.": N_(
        "The other device is busy. Try again later"
    ),
    "Vocal separation is not installed on the other device.": N_(
        "Vocal separation is not installed on the other device"
    ),
    "The other device has no library folder for songs.": N_(
        "The other device has no song folder"
    ),
    "This song already has separated vocals.": N_("This song already has separated vocals"),
    "This song has no recording in its folder.": N_("This song has no recording to send"),
    "The recording of this song was changed meanwhile.": N_(
        "The recording of this song was changed meanwhile"
    ),
}
_FILE = (
    (
        re.compile(r'"(.*)" was added here meanwhile\.'),
        N_("“{name}” was added here meanwhile and was not replaced"),
    ),
    (
        re.compile(r'"(.*)" is too large to copy\.'),
        N_("“{name}” is too large to copy"),
    ),
    (
        re.compile(r'Not enough free space on this device for "(.*)"\.'),
        N_("Not enough free space on this phone for “{name}”"),
    ),
    (
        re.compile(r'"(.*)" arrived damaged \(size or hash differs\)\.'),
        N_("“{name}” arrived damaged"),
    ),
)
_NO_ANSWER = N_("The server on this phone did not answer")


def plain(message):
    """`message` of the server in the app language; "" (no answer from the
    own server) has its own text."""
    if not message:
        return _(_NO_ANSWER)
    if message in _KNOWN:
        return _(_KNOWN[message])
    for pattern, text in _FILE:
        found = pattern.fullmatch(message)
        if found:
            return _(text).format(name=found.group(1))
    return message
