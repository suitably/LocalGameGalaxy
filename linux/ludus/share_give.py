"""The giving side: this phone's share, its one-time code and who joined."""
import time

from ludus import share
from ludus.server import share_client
from ludus.share_session import Session, describe


class GiveSession(Session):
    """`status` is the newest ShareStatus or None; the code is kept from
    opening the share, because the server does not tell it again."""

    interval = 4

    def _reset(self):
        self.status = None
        self._opened = None

    def _wanted(self):
        return self.watched

    @property
    def code(self):
        """The code that still waits for the other device, or ""."""
        status = self.status
        if not (self._opened and status and status.active and status.code_pending):
            return ""
        if status.expires_at != self._opened.expires_at:
            return ""  # the web app on this phone has opened another share
        return self._opened.code

    def minutes(self):
        """Whole minutes until the share ends."""
        if not (self.status and self.status.active):
            return 0
        return share.minutes_left(self.status.expires_at, time.time() * 1000)

    def code_minutes(self):
        if not self.code:
            return 0
        return share.minutes_left(self._opened.code_expires_at, time.time() * 1000)

    def open(self):
        def opened(result):
            self._opened = result
            self.status = None  # of the share before: not this code's
            self.refresh()  # `busy` is over by now

        self._action(share_client.open_share, opened)

    def close(self):
        def closed(_result):
            self._opened = None
            self.status = None
            self.refresh()  # `busy` is over by now

        self._action(share_client.close_share, closed)

    def _poll(self):
        def answered(status, error):
            self._asking = False
            if error is None:
                self.status, self.poll_error = status, ""
            else:
                self.poll_error = describe(error)
            self.emit("changed")

        self._call(share_client.share_status, answered)
