en: **Server setup:** the "Cloudflare 24/7" tab is gone; what it offered never worked.
de: **Server einrichten:** Der Tab „Cloudflare 24/7“ ist weg; was er anbot, lief nie.

- **Companion server: Cloudflare Workers entry removed** (#1517): `server/src/worker.ts` and `server/wrangler.toml` did not build and could not start on Workers, and the setup wizard's "Cloudflare 24/7" tab pointed to them. The public website's worker (`cloudflare/`) and the push relay worker are other programs and stay.
