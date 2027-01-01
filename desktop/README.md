# Nexumia Host (desktop app)

Nexumia Host runs the host program (`server/`) on a Windows, macOS or Linux computer: tray icon, control page in the browser, no terminal and no token to copy. The game itself stays in the browser.

- How it works, files, packages, signing, what is unverified: [`docs/tech/desktop-host-app.md`](../docs/tech/desktop-host-app.md)
- Why Go and no own window: [ADR-0018](../docs/adr/0018-desktop-host-app.md)
- Open slices and test steps per system: [`docs/tasks/DESKTOP-HOST-APP.md`](../docs/tasks/DESKTOP-HOST-APP.md)

```sh
go test ./...                                   # in desktop/
(cd ../server && npm ci)
packaging/stage-server.sh linux amd64 build/server
packaging/build.sh linux amd64 build/server v0.0.0-dev
build/app/AppRun                                # or: build/app/AppRun --self-test
```

| Folder              | What                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| `main.go`           | Flags, one instance, start and end                                                             |
| `internal/host/`    | The server as a child process: command, environment, readiness, log, state. No user interface. |
| `internal/app/`     | Settings and actions, used by the page and the tray                                            |
| `internal/panel/`   | Control page (`static/`) and its local web server                                              |
| `internal/tray/`    | Icon and menu                                                                                  |
| `internal/system/`  | Per system: folders, browser, folder dialog, start at login, lock, language                    |
| `internal/locales/` | Texts, German and English                                                                      |
| `packaging/`        | Server files, installer, disk image, AppImage                                                  |

Flags: `--background` (no page opens), `--no-tray`, `--self-test`, `--version`. `NEXUMIA_SERVER_DIR` names another folder with the server's programs.
