"""The companion server on this phone, one file per job:

- command.py     what to run: node, the server's entry file, environment
- output.py      what the server prints: redaction for the log
- client.py      HTTP calls to the running server (health, pairing code)
- interfaces.py  the device's addresses and which one guests can reach
- links.py       addresses the user opens or shares
- supervisor.py  the process: start, readiness, stop, state for the UI
"""
