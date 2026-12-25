# Room listener

The helper of [ADR-0014](../docs/adr/0014-serverless-room-handshake.md) path A: a WebRTC endpoint on one fixed UDP port that a guest's browser reaches with the data from one QR code, and a loopback WebSocket for the host page. Design and protocol: [`docs/tasks/ROOM-LISTENER.md`](../docs/tasks/ROOM-LISTENER.md).

Go (pion/webrtc), one static binary, no game logic. Licence: AGPL-3.0-or-later like the rest of the repository; dependencies are MIT and BSD.

```sh
go test -race ./...
CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o nexumia-listener .
./nexumia-listener --udp 47800 --data /path/to/data
```

| Flag                    | Default | Meaning                                                                 |
| ----------------------- | ------- | ----------------------------------------------------------------------- |
| `--udp`                 | `47800` | UDP port for all guests; `0` picks a free one                           |
| `--control`             | `0`     | Loopback TCP port for the host page; `0` picks a free one               |
| `--data`                | `.`     | Directory for `listener-cert.pem` (created once; never commit or share) |
| `--exit-on-stdin-close` | off     | Exit when stdin closes; set by the server that starts the listener      |
| `--stdio`               | off     | Host page frames as lines on stdin and stdout, no loopback port         |
| `--android-sdk`         | `0`     | API level of the Android device; set by the Android app                 |

On start it prints one JSON line to stdout (`ready`, `udp`, `control`, `certHash`, `hostToken`); logs go to stderr. The host token changes on every start.

With `--stdio` there is no loopback port and no token: `control` and `hostToken` are missing in the ready line, every later line on stdout is a frame for the host page, every line on stdin a frame from it. `{"t":"connect"}` on stdin says that a host page (re)connected. It exits when stdin closes.

| File          | What                                                                       |
| ------------- | -------------------------------------------------------------------------- |
| `hub.go`      | Channel protocol: hello, admit, drop, forwarding, limits                   |
| `hostlink.go` | Queue and writer for the frames to the host page                           |
| `rtc.go`      | Certificate, first-packet handshake (`wd1/`), one UDP port for all guests  |
| `seat.go`     | One guest's place in the hub, taken by its open event or its first message |
| `mux.go`      | The IPv4 and the IPv6 socket behind one ICE mux                            |
| `main.go`     | Flags, ready line, the host page's WebSocket                               |
| `stdio.go`    | The host page's frames over stdin and stdout (`--stdio`)                   |
| `*_test.go`   | Protocol tests with fakes; end-to-end tests with a pion guest on loopback  |

The port is bound for IPv4 and IPv6 (two sockets). Without IPv6, or when the IPv6 port is taken, the listener logs a warning and serves IPv4 only. The IPv6 tests are skipped on a machine without IPv6.

Shipped in the companion server's Docker image and x64 release archives ([deployment §4](../docs/tech/deployment.md#4-companion-server)). `notices.sh` prints the licence texts that go with the binary.

## Android

`./build-android.sh` builds the executable for `arm64-v8a`, `armeabi-v7a` and `x86_64` into `android/app/src/main/jniLibs/` and the licence texts into the app's assets (both git-ignored); all but `arm64-v8a` need the Android NDK. The app starts it with `--stdio`: [`docs/tasks/ROOM-LISTENER.md`](../docs/tasks/ROOM-LISTENER.md) §6.
