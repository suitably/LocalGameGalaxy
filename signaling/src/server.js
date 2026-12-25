import { Server } from 'bittorrent-tracker';
import { createRequire } from 'node:module';

const { version } = createRequire(import.meta.url)('../package.json');

/**
 * Tracker with the service's own HTTP endpoints (/health, /api/health and /).
 * The caller decides when and where it listens.
 */
export function createSignalingServer() {
  const server = new Server({
    udp: false, // UDP not needed for WebRTC browser signaling
    http: true, // HTTP enabled for health checks, stats, and HTTP trackers
    ws: true, // WebSockets enabled for WebRTC peer signaling
    stats: true, // Built-in /stats endpoint
  });

  // Intercept custom HTTP endpoints before bittorrent-tracker's internal router
  if (server.http) {
    server.http.prependListener('request', (req, res) => {
      const url = (req.url || '').split('?')[0];

      if (url === '/health' || url === '/api/health') {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache',
        });
        res.end(
          JSON.stringify({
            status: 'ok',
            service: 'galaxy-signaling',
            uptime: Math.floor(process.uptime()),
            torrents: Object.keys(server.torrents || {}).length,
          }),
        );
        return;
      }

      if (url === '/' && req.method === 'GET' && !req.headers.upgrade) {
        res.writeHead(200, {
          'Content-Type': 'application/json',
        });
        res.end(
          JSON.stringify({
            name: 'LocalGameGalaxy WebRTC Signaling Server',
            version,
            protocol: 'bittorrent-tracker-ws',
            endpoints: {
              websocket: `ws://${req.headers.host || 'localhost:' + server.http.address().port}`,
              health: '/health',
              stats: '/stats',
            },
          }),
        );
        return;
      }
    });
  }

  server.on('error', (err) => {
    console.error('[Signaling Server] Fatal error:', err.message);
  });

  server.on('warning', (err) => {
    console.warn('[Signaling Server] Warning:', err.message);
  });

  return server;
}
