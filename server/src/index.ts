import { serve } from '@hono/node-server';
import type { Server as HttpServer } from 'node:http';
import { createGalaxyServer } from './core/app';
import { exitOnListenError } from './core/listenError';
import { destroyPlugins } from './core/pluginLoader';
import { stopOnSignal } from './core/shutdown';
import { attachSignaling, SIGNALING_PATH } from './core/signaling';
import { cloudflareTunnel } from './core/tunnel';
import type { ServerConfig } from './core/types';
import { serverConfig } from './config';
import { stopRunningPrograms } from './utils/runProgram';
import { getLocalIp } from './utils/lanInterface';
import { buildPairingUrl, DEFAULT_APP_URL, pairingStore } from './core/pairing';
import { canOpenBrowser, openBrowser } from './utils/openBrowser';
import { warnReadOnlyDataFolders, warnUnmountedDataFolders } from './core/dataFolders';
import { RoomListener, roomListenerSettings } from './core/roomListener';

const port = serverConfig.port;
const activePlugins = (process.env.PLUGINS || 'relay,melodiq,tabletop,notes,drawpot')
  .split(',')
  .map((s) => s.trim());
const enableTunnel = process.env.ENABLE_TUNNEL === 'true' || process.argv.includes('--tunnel');

// Room listener (ADR-0014 path A): runs only when the helper binary is installed.
const listenerSettings = roomListenerSettings();
const roomListener = listenerSettings ? new RoomListener(listenerSettings) : null;

const config: ServerConfig = {
  roomListenerInfo: () => roomListener?.info ?? null,
  activePlugins,
  allowedOrigins: process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : undefined,
};

async function main(): Promise<void> {
  const app = await createGalaxyServer(config);

  const server = serve({ fetch: app.fetch, port }, async (info) => {
    roomListener?.start(); // not before the port is ours: another server may run its own
    const localIp = getLocalIp();
    console.log(`\n======================================================`);
    console.log(`🚀 NEXUMIA SERVER RUNNING (HONO)`);
    console.log(`======================================================`);
    console.log(`📍 Local URL:       http://localhost:${info.port}`);
    console.log(`🌐 Network Access:  http://${localIp}:${info.port}`);
    // Logs are kept and pasted: the token itself only when it was just made (#2195)
    console.log(
      serverConfig.isFirstRun
        ? `🔑 Security Token:  ${serverConfig.token}`
        : `🔑 Security token is ${serverConfig.tokenSource}`,
    );
    console.log(`🧩 Active Plugins:  ${config.activePlugins.join(', ')}`);
    console.log(`🛰️  Signaling:       ws://${localIp}:${info.port}${SIGNALING_PATH}`);
    if (listenerSettings) {
      console.log(`📡 Room listener:   UDP ${listenerSettings.udpPort} (direct party rooms)`);
    }
    console.log(`======================================================`);

    // One-time pairing link: opens the app's server settings, which trade the code for an API key.
    const { code } = pairingStore.issue();
    const pairingUrl = buildPairingUrl(
      process.env.APP_URL || DEFAULT_APP_URL,
      `http://localhost:${info.port}`,
      code,
    );
    console.log(`🔗 Pair the app (one-time link, valid 10 min):`);
    console.log(`👉 ${pairingUrl}`);
    console.log(`======================================================`);
    if (serverConfig.isFirstRun && canOpenBrowser()) {
      openBrowser(pairingUrl);
    }
    warnUnmountedDataFolders(serverConfig.dataFolders);
    warnReadOnlyDataFolders(serverConfig.dataFolders);

    if (enableTunnel) {
      console.log(`\n⏳ Establishing Cloudflare Quick Tunnel for friends...`);
      const tunnelUrl = await cloudflareTunnel.start(info.port);
      if (tunnelUrl) {
        console.log(`\n🔗 Public HTTPS Link (Share with friends!):`);
        console.log(`👉 ${tunnelUrl}`);
        console.log(`======================================================\n`);
      } else {
        console.log(
          `⚠️  Could not start Cloudflare tunnel. Run 'cloudflared' or check connection.`,
        );
      }
    } else {
      console.log(
        `💡 To enable zero-config public sharing, pass '--tunnel' or ENABLE_TUNNEL=true\n`,
      );
    }
  });

  exitOnListenError(server as HttpServer, port, serverConfig.portSetting, stopRunningPrograms);

  // WebRTC signaling tracker on the same port, so one public URL covers API and signaling.
  attachSignaling(server as HttpServer);

  stopOnSignal(server as HttpServer, () => {
    destroyPlugins(); // first: the jobs are saved before their programs are stopped
    stopRunningPrograms();
    roomListener?.stop();
    cloudflareTunnel.stop();
  });
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
