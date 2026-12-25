## 2026-12-25 — Room listener: limits for half-open connections (agent)

- `tasks/ROOM-LISTENER.md` §3: connections whose data channel is not open yet have limits of their own (16, 4 per source address, 10 s) (#1776). Code changed in `listener/rtc.go`; its packet parser and slot bookkeeping have unit tests now (#1606).
