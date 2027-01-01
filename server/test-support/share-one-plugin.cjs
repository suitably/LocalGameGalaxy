// Library sharing on a server that runs only one of the two library plugins (#2600). The plugins
// register what they share for the whole process, so each case has a test file of its own.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** A song folder and a game folder with one item each, in `dir`. */
function makeLibraries(dir) {
  const songs = path.join(dir, 'songs');
  const games = path.join(dir, 'games');
  fs.mkdirSync(path.join(songs, 'Band - Song'), { recursive: true });
  fs.writeFileSync(
    path.join(songs, 'Band - Song', 'Song.txt'),
    '#TITLE:Song\n#ARTIST:Band\n#MP3:Song.mp3\n#BPM:120\n: 0 4 60 La\nE\n',
  );
  fs.writeFileSync(path.join(songs, 'Band - Song', 'Song.mp3'), '0123456789');
  fs.mkdirSync(path.join(games, 'Own Game'), { recursive: true });
  fs.writeFileSync(
    path.join(games, 'Own Game', 'game.json'),
    JSON.stringify({ name: 'Own Game', widgets: { a: { type: 'card' } } }),
  );
  return { songs, games };
}

/**
 * The app of a server with `activePlugins`, both libraries configured. `log` holds what the server
 * printed, `call` is an owner's request, `shared` one of a device that joined with a code.
 */
async function startWith(t, activePlugins) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'share-one-plugin-'));
  const { songs, games } = makeLibraries(dir);
  process.env.NOTES_DIR = path.join(dir, 'notes');
  const log = [];
  t.mock.method(console, 'log', (...args) => log.push(args.join(' ')));

  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { isScanning } = require('../dist/plugins/tabletop/services/scanner.js');
  serverConfig.tabletopDirectories = [games];
  serverConfig.tabletopSaveRoot = games;
  serverConfig.directories.push(songs);
  const app = await createGalaxyServer({ port: 3000, activePlugins });
  while (isScanning()) await new Promise((resolve) => setTimeout(resolve, 5));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

  const request = (url, token, method, body) =>
    app.request(
      url,
      {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      },
      { incoming: { socket: { remoteAddress: '192.168.1.5' } } },
    );
  const call = (url, method = 'GET', body) => request(url, serverConfig.token, method, body);
  const { code } = await (await call('/api/share/open', 'POST')).json();
  const { token } = await (await call('/api/share/redeem', 'POST', { code })).json();
  const shared = (url) => request(url, token, 'GET');
  return { dir, songs, games, log, call, shared };
}

/** The routes of this process's port for paired hosts, called by one with every right. */
function linkCalls(stateDir) {
  const { createHostLinkApp } = require('../dist/core/hostLink/app.js');
  const { loadHostIdentity } = require('../dist/core/hostLink/identity.js');
  const { TrustStore } = require('../dist/core/hostLink/trustStore.js');
  const { registerShareLinkRoutes } = require('../dist/plugins/share/linkRoutes.js');
  const { X509Certificate } = require('node:crypto');
  const trust = new TrustStore(() => stateDir);
  const { cert, fingerprint } = loadHostIdentity(stateDir);
  const scopes = ['pull', 'process'];
  const app = createHostLinkApp(
    trust,
    async () => ({}),
    () => ({ name: 'Laptop', scopes }),
    (routes) => registerShareLinkRoutes(routes),
  );
  const socket = { getPeerX509Certificate: () => new X509Certificate(cert) };
  return async (url, method = 'GET') => {
    await trust.add({ fingerprint, name: 'Laptop', scopes, ref: 'grant' });
    return app.request(url, { method }, { incoming: { socket } });
  };
}

module.exports = { linkCalls, makeLibraries, startWith };
