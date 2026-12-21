import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Hono } from 'hono';
import type { HonoEnv } from './types';
import { requireAuth, requireMasterToken } from './auth';

/**
 * Room listener (ADR-0014 path A): the server starts the helper `nexumia-listener`
 * (`listener/` in the repository) and tells a paired host page how to reach it.
 * Protocol: docs/tasks/ROOM-LISTENER.md.
 */

const BINARY_NAME = process.platform === 'win32' ? 'nexumia-listener.exe' : 'nexumia-listener';
const DEFAULT_UDP_PORT = 47800;
const RESTART_DELAY_MS = 5000;
/** A ready line is short; a helper that prints more than this without one is not ours. */
const MAX_READY_BUFFER = 8192;

/** What the helper reports on its first stdout line. */
export interface RoomListenerInfo {
  udpPort: number;
  controlPort: number;
  certHash: string;
  hostToken: string;
}

export interface RoomListenerSettings {
  binary: string;
  udpPort: number;
  dataDir: string;
}

/** Parses the helper's ready line; null for anything else. */
export function parseReadyLine(line: string): RoomListenerInfo | null {
  let data: unknown;
  try {
    data = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const { ready, udp, control, certHash, hostToken } = data as Record<string, unknown>;
  const isPort = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 65536;
  if (ready !== true || !isPort(udp) || !isPort(control)) return null;
  if (typeof certHash !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(certHash)) return null;
  if (typeof hostToken !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(hostToken)) return null;
  return { udpPort: udp, controlPort: control, certHash, hostToken };
}

/**
 * Where the helper is and how to run it, or null when path A is off:
 * `ROOM_LISTENER=off` disables it; `ROOM_LISTENER_BIN` names the binary, else a
 * `nexumia-listener` next to the server's entry file or in the working directory is used.
 */
export function roomListenerSettings(
  env: NodeJS.ProcessEnv = process.env,
  searchDirs: string[] = [path.dirname(process.argv[1] ?? ''), process.cwd()],
): RoomListenerSettings | null {
  if (env.ROOM_LISTENER === 'off') return null;
  const candidates = env.ROOM_LISTENER_BIN
    ? [path.resolve(env.ROOM_LISTENER_BIN)]
    : searchDirs.map((dir) => path.join(dir, BINARY_NAME));
  const binary = candidates.find((file) => {
    try {
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  });
  if (!binary) return null;
  const port = Number(env.ROOM_LISTENER_UDP_PORT);
  const dataDir = env.ROOM_LISTENER_DIR
    ? path.resolve(env.ROOM_LISTENER_DIR)
    : env.CONFIG_PATH
      ? path.join(path.dirname(path.resolve(env.CONFIG_PATH)), 'room-listener')
      : path.resolve('room-listener');
  return {
    binary,
    udpPort: Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_UDP_PORT,
    dataDir,
  };
}

/** This device's IPv4 addresses in local networks (the listener is IPv4 only). */
export function lanAddresses(
  interfaces: ReturnType<typeof os.networkInterfaces> = os.networkInterfaces(),
): string[] {
  const found: string[] = [];
  for (const list of Object.values(interfaces)) {
    for (const entry of list ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) found.push(entry.address);
    }
  }
  return found;
}

export interface RoomListenerOptions {
  restartDelayMs?: number;
  spawnProcess?: (binary: string, args: string[]) => ChildProcess;
  log?: (message: string) => void;
}

/** Runs the helper and restarts it after a crash. `info` is null while it is not ready. */
export class RoomListener {
  private child: ChildProcess | null = null;
  private current: RoomListenerInfo | null = null;
  private stopped = true;
  private restartTimer: NodeJS.Timeout | null = null;
  private readonly restartDelayMs: number;
  private readonly spawnProcess: (binary: string, args: string[]) => ChildProcess;
  private readonly log: (message: string) => void;

  constructor(
    private readonly settings: RoomListenerSettings,
    options: RoomListenerOptions = {},
  ) {
    this.restartDelayMs = options.restartDelayMs ?? RESTART_DELAY_MS;
    this.spawnProcess =
      options.spawnProcess ??
      ((binary, args) => spawn(binary, args, { stdio: ['pipe', 'pipe', 'pipe'] }));
    this.log = options.log ?? ((message) => console.log(`[RoomListener] ${message}`));
  }

  get info(): RoomListenerInfo | null {
    return this.current;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.launch();
  }

  /** Stops the helper for good (closing its stdin makes it exit by itself too). */
  stop(): void {
    this.stopped = true;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = null;
    this.current = null;
    this.child?.kill();
    this.child = null;
  }

  private launch(): void {
    const { binary, udpPort, dataDir } = this.settings;
    let child: ChildProcess;
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      child = this.spawnProcess(binary, [
        '--udp',
        String(udpPort),
        '--control',
        '0',
        '--data',
        dataDir,
        '--exit-on-stdin-close',
      ]);
    } catch (error) {
      this.log(`could not start: ${error instanceof Error ? error.message : String(error)}`);
      this.scheduleRestart();
      return;
    }
    this.child = child;
    let buffer = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      if (this.current || this.child !== child) return;
      buffer += chunk.toString();
      const end = buffer.indexOf('\n');
      if (end < 0) {
        if (buffer.length > MAX_READY_BUFFER) buffer = '';
        return;
      }
      const info = parseReadyLine(buffer.slice(0, end));
      buffer = '';
      if (info) {
        this.current = info;
        this.log(`ready on UDP ${info.udpPort}`);
      }
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString().trim();
      if (text) this.log(text);
    });
    const ended = (reason: string) => {
      if (this.child !== child) return;
      this.child = null;
      this.current = null;
      if (this.stopped) return;
      this.log(`${reason}; restarting in ${this.restartDelayMs} ms`);
      this.scheduleRestart();
    };
    child.on('error', (error) => ended(`failed: ${error.message}`));
    child.on('exit', (code) => ended(`exited with code ${code ?? 'null'}`));
  }

  private scheduleRestart(): void {
    if (this.stopped || this.restartTimer) return;
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (!this.stopped) this.launch();
    }, this.restartDelayMs);
    this.restartTimer.unref?.();
  }
}

/** What `GET /api/room-listener` answers. */
export type RoomListenerResponse =
  | { available: false }
  | {
      available: true;
      udpPort: number;
      certHash: string;
      addresses: string[];
      /** WebSocket of the helper for the host page; reachable on this device only. */
      controlUrl: string;
    };

export function roomListenerResponse(
  info: RoomListenerInfo | null,
  addresses: string[] = lanAddresses(),
): RoomListenerResponse {
  if (!info) return { available: false };
  return {
    available: true,
    udpPort: info.udpPort,
    certHash: info.certHash,
    addresses,
    controlUrl: `ws://127.0.0.1:${info.controlPort}/host?token=${info.hostToken}`,
  };
}

/**
 * `GET /api/room-listener`: only for the owner's app (master token or a management key,
 * which every paired device has), because the answer holds the host token.
 */
export function registerRoomListenerRoutes(
  app: Hono<HonoEnv>,
  getInfo: () => RoomListenerInfo | null,
  getAddresses: () => string[] = lanAddresses,
): void {
  app.get('/api/room-listener', requireAuth, requireMasterToken, (c) =>
    c.json(roomListenerResponse(getInfo(), getAddresses())),
  );
}
