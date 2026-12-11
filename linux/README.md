# Party Games (Ludus)

Host [Nexumia](https://nexumia.de) party games and karaoke from a Linux
phone running [Phosh](https://phosh.mobi/). The app runs the Nexumia
companion server on the phone, so songs are downloaded to and played from
the phone itself; the games open in the web browser.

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

## Tests

```sh
PHOSH_TOOLKIT=../phosh-toolkit /usr/bin/python3 -m pytest -q linux/tests
```

## Support

Development is supported through [Liberapay](https://liberapay.com/suitably).

## License

AGPL-3.0-or-later, see [LICENSE](../LICENSE).
