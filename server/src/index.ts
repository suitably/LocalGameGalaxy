import { serve } from '@hono/node-server';
import type { Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createGalaxyServer } from './core/app';
import { exitOnListenError, exitOnLocalPortTaken } from './core/listenError';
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
import type { HostLink } from './core/hostLink/listener';
import { hasLibrary } from './core/activePlugins';
import { startConfiguredHostLink } from './core/hostLink/start';
import { hostDiscovery } from './core/discovery/discovery';
import { checkName, MAX_NAME_CHARS } from './core/discovery/record';
import os from 'node:os';

const port = serverConfig.port;
const activePlugins = (process.env.PLUGINS || 'relay,melodiq,tabletop,notes,drawpot')
  .split(',')
  .map((s) => s.trim());
const enableTunnel = process.env.ENABLE_TUNNEL === 'true' || process.argv.includes('--tunnel');

// Room listener (ADR-0014 path A): runs only when the helper binary is installed.
const listenerSettings = roomListenerSettings();
const roomListener = listenerSettings ? new RoomListener(listenerSettings) : null;

// Port for paired hosts (ADR-0015 decision 4); null until it is open.
let hostLink: HostLink | null = null;

const config: ServerConfig = {
  hostLinkInfo: () => hostLink && { port: hostLink.port, fingerprint: hostLink.fingerprint },
  roomListenerInfo: () => roomListener?.info ?? null,
  activePlugins,
  allowedOrigins: process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : undefined,
};

/** Lets other hosts on this network find this one, and finds them (ADR-0015 decision 4). */
async function startDiscovery(plainPort: number): Promise<void> {
  const name = checkName([...os.hostname()].slice(0, MAX_NAME_CHARS).join('')) ?? 'Host';
  await hostDiscovery.start(
    hostLink && {
      fingerprint: hostLink.fingerprint,
      linkPort: hostLink.port,
      plainPort,
      name,
    },
  );
}

async function main(): Promise<void> {
  await exitOnLocalPortTaken(port, serverConfig.portSetting);

  let portOpened: (info: AddressInfo) => void;
  // The port comes first (#2457): the plugins continue the saved jobs and delete their partial
  // files, and the room listener takes a port of its own. All that may belong to another server.
  const opened = new Promise<AddressInfo>((resolve) => (portOpened = resolve));
  const loading = opened.then(() => createGalaxyServer(config));

  // A request that arrives while the plugins load waits for them.
  const server = serve(
    { fetch: async (request, env) => (await loading).fetch(request, env), port },
    (info) => portOpened(info),
  );
  exitOnListenError(server as HttpServer, port, serverConfig.portSetting);
  // Node ends a request that takes longer than 5 minutes to arrive, also while it is still coming
  // in: too short for a song with a video over a slow Wi-Fi. The headers keep Node's 60 s.
  (server as HttpServer).requestTimeout = 60 * 60 * 1000;

  // WebRTC signaling tracker on the same port, so one public URL covers API and signaling.
  attachSignaling(server as HttpServer);

  const announce = async (info: AddressInfo): Promise<void> => {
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
    if (hostLink) {
      console.log(`🔐 Paired hosts:    TCP ${hostLink.port} (TLS)`);
    }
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
  };

  await loading;
  stopOnSignal(server as HttpServer, () => {
    destroyPlugins(); // first: the jobs are saved before their programs are stopped
    stopRunningPrograms();
    roomListener?.stop();
    cloudflareTunnel.stop();
    void hostDiscovery.stop();
  });
  roomListener?.start();
  // after the main port: a second server on the same files must not write an identity
  await opened;
  hostLink = await startConfiguredHostLink(config.activePlugins);
  await announce(await opened);
  // only where the share routes exist: they hold the switch that turns the announcement off
  if (hasLibrary(config.activePlugins)) {
    await startDiscovery((await opened).port);
  }
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
