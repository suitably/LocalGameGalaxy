en: **Server:** if its port is taken, it now says so in one sentence and names the setting to change.
de: **Server:** Ist sein Port belegt, sagt er das jetzt in einem Satz und nennt die Einstellung dafür.

- **Companion server: a busy port is one sentence** (#2457): a second start, or another program on the port, ended in a Node stack trace. The server now names the port and where it is set (`PORT` or the path of `config.json`) and ends with exit code 1; the same for a port that needs more rights. The start scripts of the server archives no longer check port 3000, which was wrong for a server on another port, and no longer offer to end the program there.
