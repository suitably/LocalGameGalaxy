import os from 'node:os';
import { createSignalingServer } from './server.js';

const PORT = Number(process.env.PORT || process.env.TRACKER_PORT || 8000);
const HOST = process.env.HOST || process.env.TRACKER_HOST || '0.0.0.0';

const server = createSignalingServer();

function getLocalIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

server.listen(PORT, HOST, () => {
  const localIp = getLocalIp();
  console.log('======================================================');
  console.log('🛰️  LOCAL GAME GALAXY / WEBRTC SIGNALING SERVICE');
  console.log('======================================================');
  console.log(`📍 WebSocket URL:    ws://localhost:${PORT}`);
  console.log(`🌐 Network Access:   ws://${localIp}:${PORT}`);
  console.log(`💚 Health Check:     http://localhost:${PORT}/health`);
  console.log(`📊 Statistics:       http://localhost:${PORT}/stats`);
  console.log('======================================================\n');
});

// Graceful shutdown
const shutdown = () => {
  console.log('\nShutting down signaling server...');
  server.close(() => {
    console.log('Signaling server terminated.');
    process.exit(0);
  });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
