import { spawn, type ChildProcess } from 'child_process';

/** `api.trycloudflare.com` is no tunnel: cloudflared names it when a tunnel cannot be created. */
const TUNNEL_URL = /https:\/\/(?!api\.)[a-zA-Z0-9-]+\.trycloudflare\.com/;
const START_TIMEOUT_MS = 12_000;
/** Doubles with each failed start: Cloudflare limits how often a quick tunnel can be created. */
const RESTART_DELAY_MS = 5000;
const MAX_RESTART_DELAY_MS = 5 * 60 * 1000;

interface TunnelOptions {
  startTimeoutMs?: number;
  restartDelayMs?: number;
  spawnProcess?: (localPort: number) => ChildProcess;
  log?: (message: string) => void;
}

/**
 * Cloudflare Quick Tunnel. `getUrl()` is null while no tunnel runs, so nobody gets the address of
 * a dead one (#1540); cloudflared is started again after it ended and gets a new address then.
 */
export class CloudflareTunnel {
  private process: ChildProcess | null = null;
  private tunnelUrl: string | null = null;
  private stopped = true;
  private restartTimer: NodeJS.Timeout | null = null;
  private restartDelayMs: number;
  /** Answers the `start` call that still waits for an address. */
  private answerStart: ((url: string | null) => void) | null = null;
  private readonly options: Required<TunnelOptions>;

  constructor(options: TunnelOptions = {}) {
    this.options = {
      startTimeoutMs: START_TIMEOUT_MS,
      restartDelayMs: RESTART_DELAY_MS,
      // Run cloudflared tunnel --url http://localhost:PORT
      spawnProcess: (localPort) =>
        spawn('cloudflared', ['tunnel', '--url', `http://localhost:${localPort}`], {
          stdio: ['ignore', 'pipe', 'pipe'],
        }),
      log: (message) => console.warn(`[Tunnel] ${message}`),
      ...options,
    };
    this.restartDelayMs = this.options.restartDelayMs;
  }

  /** Resolves with the public address, or null when there is none in time. */
  public start(localPort: number): Promise<string | null> {
    this.stopped = false;
    return new Promise((resolve) => {
      const timeout = setTimeout(() => this.answer(null), this.options.startTimeoutMs);
      this.answerStart = (url) => {
        clearTimeout(timeout);
        resolve(url);
      };
      this.launch(localPort);
    });
  }

  public getUrl(): string | null {
    return this.tunnelUrl;
  }

  public stop(): void {
    this.stopped = true;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = null;
    this.tunnelUrl = null;
    this.process?.kill();
    this.process = null;
    this.answer(null);
  }

  private answer(url: string | null): void {
    this.answerStart?.(url);
    this.answerStart = null;
  }

  private launch(localPort: number): void {
    let child: ChildProcess;
    try {
      child = this.options.spawnProcess(localPort);
    } catch (e: unknown) {
      this.ended(localPort, `cloudflared failed: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    this.process = child;

    const handleOutput = (data: Buffer) => {
      if (this.process !== child || this.tunnelUrl) return;
      const match = TUNNEL_URL.exec(data.toString());
      if (!match) return;
      this.tunnelUrl = match[0];
      this.restartDelayMs = this.options.restartDelayMs;
      // the caller of `start` prints the first address itself
      if (this.answerStart) this.answer(this.tunnelUrl);
      else this.options.log(`Public address: ${this.tunnelUrl}`);
    };
    child.stdout?.on('data', handleOutput);
    child.stderr?.on('data', handleOutput);

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (this.process !== child) return;
      if (err.code === 'ENOENT') {
        // not installed: trying again does not help
        this.options.log('cloudflared was not found');
        this.stop();
      } else {
        this.ended(localPort, `cloudflared failed: ${err.message}`);
      }
    });
    child.on('exit', (code, signal) => {
      if (this.process === child) this.ended(localPort, `cloudflared ended (${code ?? signal})`);
    });
  }

  private ended(localPort: number, reason: string): void {
    this.process = null;
    this.tunnelUrl = null;
    this.answer(null);
    if (this.stopped) return;
    const delay = this.restartDelayMs;
    this.restartDelayMs = Math.min(delay * 2, MAX_RESTART_DELAY_MS);
    this.options.log(`${reason}; there is no public address, starting again in ${delay / 1000} s`);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      this.launch(localPort);
    }, delay);
    this.restartTimer.unref();
  }
}

export const cloudflareTunnel = new CloudflareTunnel();
