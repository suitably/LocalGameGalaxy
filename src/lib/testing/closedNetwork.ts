import type { Socket } from 'node:net';
import { afterAll, afterEach, expect } from 'vitest';

/** Connections refused since the last check, as messages. */
let refused: string[] = [];
const allowedPorts = new Set<number>();

/** Lets this test file reach a server it started itself on this machine. */
export const allowLocalPort = (port: number) => void allowedPorts.add(port);

/** Hands over the refused connections, so that they no longer fail the test. */
export function takeRefused(): string[] {
  const taken = refused;
  refused = [];
  return taken;
}

interface Target {
  host?: string;
  port?: number | string;
  path?: string | null;
}

/** `connect(options)`, `connect(port, host?)`, `connect(path)`, or Node's own call with these in a list. */
function targetOf(args: unknown[]): Target {
  const [first, second] = Array.isArray(args[0]) ? (args[0] as unknown[]) : args;
  if (first && typeof first === 'object') return first;
  if (typeof first === 'string' && Number.isNaN(Number(first))) return { path: first };
  return { port: first as number, host: typeof second === 'string' ? second : undefined };
}

const isLocal = (host: string) => ['localhost', '127.0.0.1', '::1'].includes(host);

/**
 * No test talks to a real server (#2610): every TCP connection (`fetch`, `XMLHttpRequest`, WebSocket)
 * is refused before it leaves, and the test that opened it fails even when the code under test
 * swallows the error. Called once per test file by `setup.ts`.
 */
export function closeNetwork() {
  // For `happy-dom` files Vite replaces an imported `node:net` and a plain `process` with stand-ins.
  const node = globalThis.process;
  const { prototype } = node.getBuiltinModule('node:net').Socket;
  const connect = prototype.connect as (this: Socket, ...args: unknown[]) => Socket;
  prototype.connect = function (this: Socket, ...args: unknown[]) {
    const { host = 'localhost', port, path } = targetOf(args);
    // A path is a pipe on this machine, e.g. to a child process.
    if (path || (isLocal(host) && allowedPorts.has(Number(port)))) {
      return connect.apply(this, args);
    }
    const test = expect.getState().currentTestName ?? 'this file, outside its tests,';
    const message = `"${test}" tried to open ${host}:${port}; mock fetch or the module that asks`;
    refused.push(message);
    node.nextTick(() => this.destroy(new Error(message)));
    return this;
  } as typeof prototype.connect;

  const failOnRefused = () => {
    const messages = new Set(takeRefused());
    if (messages.size > 0) throw new Error([...messages].join('\n'));
  };
  afterEach(failOnRefused);
  afterAll(failOnRefused);
}
