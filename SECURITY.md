# Security policy

## Report a vulnerability

Please report security problems privately, not in a public issue, pull request or the app's "Report a problem" dialog (it creates a public issue).

1. **GitHub (preferred):** [report a vulnerability](https://github.com/suitably/LocalGameGalaxy/security/advisories/new). Only you and the maintainers see the report.
2. **E-mail**, without a GitHub account: [support@nexumia.de](mailto:support@nexumia.de) with "Security" in the subject.

English and German are both fine. Helpful in a report:

- the affected part (web app, Android app, companion server, signaling tracker, push relay, room listener, Ludus) and its version or commit,
- the steps or a proof of concept, and what an attacker gains,
- what the attacker needs: a guest in the room, a device in the same network, access from the internet, a valid key,
- whether you want to be named when the fix is published.

Leave out real tokens, passwords and other people's data.

## What happens next

- We aim to confirm that the report arrived within 7 days. There is no fixed time for a fix; severe problems come first.
- Please keep the details private until a fixed version is available. The [changelog](CHANGELOG.md) then names it under "Security".
- There is no bug bounty.

## Supported versions

Fixes go into `main` and the next release; older releases get none.

| Version                                                                                              | Supported |
| ---------------------------------------------------------------------------------------------------- | --------- |
| `main`, which is also the hosted app at <https://games.nexumia.de>                                   | yes       |
| The latest [release](https://github.com/suitably/LocalGameGalaxy/releases) (`v…`, Ludus: `ludus-v…`) | yes       |
| Older releases                                                                                       | no        |

## Testing

Test on your own installation: every part runs locally ([README](README.md#3-local-development-setup)). On the hosted app use only your own rooms and data, and no load or denial-of-service tests.

How the companion server decides who may do what, and which gaps are known: [server security](docs/tech/server-security.md).

A vulnerability in a dependency belongs to that project; tell us too if it can be exploited through this app.
