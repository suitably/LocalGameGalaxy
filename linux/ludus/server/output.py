"""What the server prints: lines for the app's log without secrets."""
import re

REDACTED = "[hidden]"
# "🔑 Security Token:  abc", and one-time codes or tokens inside links.
_TOKEN_LINE = re.compile(r"(Security Token:\s*)\S+")
_QUERY_SECRET = re.compile(r"([?&](?:code|token|apiKey)=)[^&\s]+")


def redact(line, token=""):
    """`line` as it may be shown and put into a problem report."""
    line = _TOKEN_LINE.sub(rf"\1{REDACTED}", line)
    line = _QUERY_SECRET.sub(rf"\1{REDACTED}", line)
    if token:
        line = line.replace(token, REDACTED)
    return line.rstrip()


def last_error(lines):
    """The newest non-empty log line, to tell the user why the server
    stopped; empty when it printed nothing."""
    for line in reversed(lines):
        if line.strip():
            return line.strip()
    return ""
