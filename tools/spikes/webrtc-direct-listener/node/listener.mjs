// Spike for ADR-0014 path A (not product code): a WebRTC listener that a
// browser reaches with no signaling. See ../README.md.
//
//   node listener.mjs [--udp 47800] [--http 47801] [--key roomkey] [--host 192.168.1.20]
//
// - one fixed UDP port, shared by all guests (libdatachannel ICE UDP mux)
// - one certificate, created once (cert.pem / key.pem next to this file)
// - the guest's ICE user name and password are read from its first STUN
//   packet (USERNAME = "<host name>:<guest name>"). Two variants:
//     v2 (default): the guest leaves its offer alone and names the host
//        "wd1/<guest password>" in the answer it builds.
//     v1 (?munge):  the guest rewrites its own user name and password to one
//        random string and uses it for the host too.
// - the guest's DTLS fingerprint is not checked; the guest proves membership
//   with the room key in its first message
// - a local WebSocket (/host) stands in for the host page; guests stay
//   connected while it reloads
import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import nodeDataChannel from 'node-datachannel';
import { WebSocketServer } from 'ws';

if (process.argv.includes('--debug'))
  nodeDataChannel.initLogger('Debug', (level, text) => console.log(level, text));
const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const UDP_PORT = Number(arg('udp', 47800));
const HTTP_PORT = Number(arg('http', 47801));
const ROOM_KEY = arg('key', 'spike-room-key');
const lanAddress = () =>
  Object.values(networkInterfaces())
    .flat()
    .find((a) => a && a.family === 'IPv4' && !a.internal)?.address ?? '127.0.0.1';
const HOST = arg('host', lanAddress());
// IPv4 only: libjuice opens a dual-stack socket by default, which fails on a
// machine without IPv6 (this container). A product listener needs both.
const BIND = arg('bind', '0.0.0.0');

// --- certificate, created once -------------------------------------------
const certFile = join(here, 'cert.pem');
const keyFile = join(here, 'key.pem');
if (!existsSync(certFile)) {
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:prime256v1',
      '-nodes',
      '-keyout',
      keyFile,
      '-out',
      certFile,
      '-days',
      '3650',
      '-subj',
      '/CN=nexumia-host',
    ],
    { stdio: 'ignore' },
  );
}
const fingerprint = new X509Certificate(readFileSync(certFile)).fingerprint256; // AA:BB:…
const hash = Buffer.from(fingerprint.replaceAll(':', ''), 'hex').toString('base64url');
const joinFragment = `wd=${HOST}:${UDP_PORT}:${hash}`;

// --- peers ------------------------------------------------------------------
/** ufrag -> { pc, dc, id, authed } */
const peers = new Map();
let hostSocket = null;
let lastState = null;
const toHost = (msg) => hostSocket?.readyState === 1 && hostSocket.send(JSON.stringify(msg));
const roster = () => [...peers.values()].filter((p) => p.authed).map((p) => p.id);

const mux = new nodeDataChannel.IceUdpMuxListener(UDP_PORT, BIND);
mux.onUnhandledStunRequest(({ ufrag, localUfrag, host, port }) => {
  if (peers.has(ufrag)) return;
  const guestPwd = localUfrag.startsWith('wd1/')
    ? localUfrag.slice(4)
    : localUfrag === ufrag
      ? ufrag
      : '';
  if (guestPwd.length < 22) return;
  const pc = new nodeDataChannel.PeerConnection(`guest-${ufrag.slice(0, 6)}`, {
    iceServers: [],
    enableIceUdpMux: true,
    disableAutoNegotiation: true,
    bindAddress: BIND,
    portRangeBegin: UDP_PORT,
    portRangeEnd: UDP_PORT,
    disableFingerprintVerification: true,
    certificatePemFile: certFile,
    keyPemFile: keyFile,
  });
  const peer = { pc, dc: null, id: null, authed: false };
  peers.set(ufrag, peer);
  const drop = () => {
    if (peers.get(ufrag) !== peer) return;
    peers.delete(ufrag);
    if (peer.authed) toHost({ t: 'left', id: peer.id, roster: roster() });
    try {
      pc.close();
    } catch {
      /* already closed */
    }
  };
  pc.onStateChange((state) => {
    console.log(`[${ufrag.slice(0, 6)}] ${state}`);
    if (state === 'failed' || state === 'closed' || state === 'disconnected') drop();
  });
  pc.onDataChannel((dc) => {
    peer.dc = dc;
    dc.onMessage((raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (!peer.authed) {
        if (msg.t !== 'hello' || msg.key !== ROOM_KEY) return drop();
        peer.authed = true;
        peer.id = String(msg.id);
        dc.sendMessage(
          JSON.stringify({ t: 'welcome', state: lastState, hostOnline: Boolean(hostSocket) }),
        );
        return toHost({ t: 'joined', id: peer.id, roster: roster() });
      }
      toHost({ t: 'msg', from: peer.id, data: msg });
    });
    dc.onClosed(drop);
  });
  // The guest's "offer" is never received; it is rebuilt from the STUN packet.
  pc.setRemoteDescription(
    [
      'v=0',
      `o=- 0 0 IN IP4 ${host}`,
      's=-',
      't=0 0',
      `m=application ${port} UDP/DTLS/SCTP webrtc-datachannel`,
      `c=IN IP4 ${host}`,
      'a=mid:0',
      `a=ice-ufrag:${ufrag}`,
      `a=ice-pwd:${guestPwd}`,
      `a=fingerprint:sha-256 ${Array(32).fill('00').join(':')}`,
      'a=setup:active',
      'a=sctp-port:5000',
      'a=max-message-size:262144',
      '',
    ].join('\r\n'),
    'offer',
  );
  pc.setLocalDescription('answer', { iceUfrag: localUfrag, icePwd: localUfrag });
  pc.addRemoteCandidate(`candidate:1 1 UDP 2130706431 ${host} ${port} typ host`, '0');
  setTimeout(() => {
    if (!peer.authed) drop();
  }, 15000);
});

// --- stand-in for the hosted page + the host page's local socket -------------
const pages = { '/guest.html': 'guest.html', '/host.html': 'host.html' };
const http = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/join.json') {
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ fragment: joinFragment, key: ROOM_KEY }));
  }
  if (!pages[path]) return res.writeHead(404).end();
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(readFileSync(join(here, '..', 'web', pages[path])));
});
new WebSocketServer({ server: http, path: '/host' }).on('connection', (ws) => {
  hostSocket = ws;
  ws.send(JSON.stringify({ t: 'roster', roster: roster() }));
  ws.on('message', (raw) => {
    const msg = JSON.parse(String(raw)); // { to?: id, state?: true, data }
    if (msg.state) lastState = msg.data;
    for (const p of peers.values()) {
      if (p.authed && (!msg.to || msg.to === p.id) && p.dc?.isOpen())
        p.dc.sendMessage(JSON.stringify(msg.data));
    }
  });
  ws.on('close', () => {
    if (hostSocket === ws) hostSocket = null;
  });
});
http.listen(HTTP_PORT, () => {
  console.log(`listener udp ${HOST}:${UDP_PORT}  fingerprint ${fingerprint}`);
  console.log(`guest  http://localhost:${HTTP_PORT}/guest.html?key=${ROOM_KEY}#${joinFragment}`);
  console.log(`host   http://localhost:${HTTP_PORT}/host.html`);
});
// `mux` must stay referenced: as a module-level constant that nothing uses it
// is garbage collected after a few seconds and the UDP port closes silently.
process.on('SIGINT', () => {
  mux.stop();
  nodeDataChannel.cleanup();
  process.exit(0);
});
