import { spawn } from 'node:child_process';

export interface ProgramResult {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
}

interface RunOptions {
  /** Each non-empty line of output, trimmed, as it arrives. */
  onLine?: (line: string, stream: 'stdout' | 'stderr') => void;
  /** Added to the error when the program is not installed: what needs it, how to get it. */
  missingHint?: string;
}

/**
 * Runs a program and always settles (#1305): resolves with its exit code or signal, rejects when
 * it cannot be started. Use it instead of `spawn` for a program that runs to its end: without an
 * `error` listener a missing program ends the whole server, and Node may send `close` after `error`.
 */
export function runProgram(
  command: string,
  args: string[],
  { onLine, missingHint }: RunOptions = {},
): Promise<ProgramResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args);
    // first, because without free file handles the child has no output streams
    child.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') return reject(err);
      const message = `${command} was not found on the server.`;
      reject(new Error(missingHint ? `${message} ${missingHint}` : message, { cause: err }));
    });

    const output = { stdout: '', stderr: '' };
    for (const stream of ['stdout', 'stderr'] as const) {
      child[stream]?.setEncoding('utf-8').on('data', (text: string) => {
        output[stream] += text;
        if (!onLine) return;
        for (const line of text.split('\n')) if (line.trim()) onLine(line.trim(), stream);
      });
    }
    child.on('close', (code, signal) => resolve({ code, signal, ...output }));
  });
}
