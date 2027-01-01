# Party Games (Ludus)

Host [Nexumia](https://nexumia.de) party games and karaoke from a Linux
phone running [Phosh](https://phosh.mobi/). The app makes the phone a
Nexumia host (it runs the program in `server/`), so songs are downloaded to and played from
the phone itself; the games open in the web browser.

Playing without internet: open the game once with internet, on this phone
and on every guest's phone, and keep it open for a moment while it is
stored (about 13 MB). After that the browser starts it offline, unless
it has deleted the stored data since. Downloading songs always needs internet.

Built with [phosh-toolkit](https://github.com/nexumia-de/phosh-toolkit)
(GTK4, libadwaita, Python). Status, design and open work:
[docs/tech/linux-host-app.md](../docs/tech/linux-host-app.md).

## Run from the source tree

Check out phosh-toolkit next to this repository, then build the server
once:

```sh
cd server && npm ci && npm run build
```

Start the app (Node.js and PyGObject with GTK4/libadwaita installed):

```sh
cd linux && PYTHONPATH=../../phosh-toolkit/lib:. /usr/bin/python3 -m ludus
```

## Screenshots

`LUDUS_DEMO=screenshots` starts the app with fixed demo data and without
a server; `release.toml` lists the shots that CI takes this way:

```sh
LUDUS_DEMO=screenshots ../phosh-toolkit/scripts/screenshot.sh -i de.nexumia.Ludus \
  -a app.server-log -o shot.png -- env PYTHONPATH=linux:../phosh-toolkit/lib /usr/bin/python3 -m ludus
```

## Tests

```sh
PHOSH_TOOLKIT=../phosh-toolkit /usr/bin/python3 -m pytest -q linux/tests
```

The translation tests need gettext (`msgfmt`, `xgettext`, `msgcmp`). Texts and
catalogues: [linux-host-app §1b](../docs/tech/linux-host-app.md#1b-languages).

## Flatpak

`de.nexumia.Ludus.yml` bundles the app, Node.js, the server, the room
listener and yt-dlp;
CI builds it for x86_64 and aarch64 (workflow "Linux app Flatpak"). The
sandboxed build has no network, so the server's npm packages are listed
in `flatpak/server-npm-sources.json`. Regenerate it after every change
of `server/package-lock.json`
([flatpak-node-generator](https://github.com/flatpak/flatpak-builder-tools/tree/master/node)):

```sh
flatpak-node-generator npm server/package-lock.json -o linux/flatpak/server-npm-sources.json
python3 linux/flatpak/trim-npm-sources.py server/package-lock.json linux/flatpak/server-npm-sources.json
```

The second command drops the packages npm installs on other platforms
only (native TypeScript and esbuild builds for Windows, macOS, ...);
without it the app's source bundle grows by about 260 MB.

CI (workflow "Linux app") fails when the two files do not match. The same
check runs locally, without network:

```sh
python3 linux/flatpak/check-npm-sources.py
```

The room listener's Go modules are listed in
`flatpak/listener-go-sources.json`. Regenerate it after every change of
`listener/go.sum` (a test checks it):

```sh
python3 linux/flatpak/generate-listener-go-sources.py listener/go.sum linux/flatpak/listener-go-sources.json
```

## Support

Development is supported through [Liberapay](https://liberapay.com/suitably).

## License

AGPL-3.0-or-later, see [LICENSE](../LICENSE).
