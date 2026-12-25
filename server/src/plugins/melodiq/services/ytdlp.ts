/**
 * yt-dlp binary management for the Melodiq plugin: find, install, run [ID: SERVER-MELODIQ-YTDLP]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { runProgram } from '../../../utils/runProgram';

const PROBE_TIMEOUT_MS = 4000;

/** Whether the program starts; asked without blocking the other requests (#1530). */
const runs = (bin: string): Promise<boolean> =>
  promisify(execFile)(bin, ['--version'], { timeout: PROBE_TIMEOUT_MS }).then(
    () => true,
    () => false,
  );

async function findYtDlpBin(): Promise<string | null> {
  const candidates = [
    'yt-dlp',
    path.join(__dirname, '../../../../yt-dlp'),
    path.join(process.cwd(), 'yt-dlp'),
    '/tmp/yt-dlp',
    '/usr/local/bin/yt-dlp',
    `${process.env.HOME || '/root'}/.local/bin/yt-dlp`,
    `${process.env.HOME || '/root'}/.npm-global/bin/yt-dlp`,
  ];
  for (const bin of candidates) {
    if (await runs(bin)) return bin;
  }
  return null;
}

/** True when the program ran and succeeded; a missing program counts as a failure. */
const succeeds = (command: string, args: string[]): Promise<boolean> =>
  runProgram(command, args).then(
    ({ code }) => code === 0,
    () => false,
  );

/** A download that stalls ends by itself, else it blocks the job queue (#1492). */
const CURL_LIMITS = ['--connect-timeout', '15', '--max-time', '300'];
const WGET_LIMITS = ['--timeout=30', '--tries=2'];

async function downloadYtDlpFile(dest: string, url: string): Promise<boolean> {
  const downloaded =
    (await succeeds('curl', [...CURL_LIMITS, '-L', url, '-o', dest])) ||
    (await succeeds('wget', [...WGET_LIMITS, url, '-O', dest]));
  if (!downloaded) return false;
  try {
    fs.chmodSync(dest, 0o755);
    return true;
  } catch {
    return false;
  }
}

/** Downloads the yt-dlp binary from GitHub into the first writable candidate path that then runs. */
async function downloadYtDlpBinary(job: { log: string[] }): Promise<boolean> {
  const destPaths = [
    path.join(__dirname, '../../../../yt-dlp'),
    path.join(process.cwd(), 'yt-dlp'),
    '/tmp/yt-dlp',
  ];
  const urls = [
    'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp',
    'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux',
  ];
  for (const dest of destPaths) {
    for (const url of urls) {
      job.log.push(`Downloading ${url} to ${dest}...`);
      const ok = await downloadYtDlpFile(dest, url);
      if (!ok) continue;
      if (await runs(dest)) {
        job.log.push(`Successfully downloaded and verified yt-dlp at ${dest}`);
        return true;
      }
      await fs.promises.rm(dest, { force: true }).catch(() => undefined);
    }
  }
  return false;
}

async function installYtDlp(job: { log: string[] }): Promise<boolean> {
  job.log.push('Attempting to install yt-dlp via pip3...');
  const args = ['install', '--user', '--break-system-packages', '--quiet', 'yt-dlp'];
  if ((await succeeds('pip3', args)) && (await findYtDlpBin())) return true;
  job.log.push('pip3 is missing or failed. Downloading yt-dlp binary from GitHub...');
  return downloadYtDlpBinary(job);
}

/** The search for yt-dlp or its result; null when it found nothing and once the program is gone. */
let known: Promise<string | null> | null = null;
let installing: Promise<string> | null = null;

/** The yt-dlp to run, or null. Callers at the same time share one search (#1530). */
function lookUpYtDlp(): Promise<string | null> {
  known ??= findYtDlpBin().then((bin) => {
    if (!bin) known = null;
    return bin;
  });
  return known;
}

export const isYtDlpInstalled = async (): Promise<boolean> => (await lookUpYtDlp()) !== null;

/** yt-dlp is missing and whoever asked may not install programs on the host (#1736). */
export class YtDlpMissingError extends Error {
  override name = 'YtDlpMissingError';

  constructor() {
    super('yt-dlp is not installed on the server. A key with management rights can install it.');
  }
}

async function installAndFind(job: { log: string[] }): Promise<string> {
  job.log.push('yt-dlp not found. Installing...');
  const ok = await installYtDlp(job);
  if (!ok)
    throw new Error(
      'yt-dlp installation failed. Please install yt-dlp and ffmpeg manually on the host.',
    );
  const bin = await lookUpYtDlp();
  if (!bin) throw new Error('yt-dlp installed but not found in PATH. Restart the server.');
  job.log.push('yt-dlp installed successfully.');
  return bin;
}

/**
 * Path of yt-dlp; installs it first when it is missing and `mayInstallTools` is set. Callers with
 * that right share one installation.
 */
export async function ensureYtDlp(job: {
  log: string[];
  mayInstallTools?: boolean;
}): Promise<string> {
  const bin = await lookUpYtDlp();
  if (bin) return bin;
  if (!job.mayInstallTools) throw new YtDlpMissingError();
  installing ??= installAndFind(job).finally(() => (installing = null));
  return installing;
}

/** Runs yt-dlp and resolves with its stdout. Put `--` before an address or a search in `args`. */
export async function spawnYtDlp(
  bin: string,
  args: string[],
  onLine?: (line: string) => void,
  abort?: AbortSignal,
): Promise<string> {
  const { code, signal, stdout, stderr } = await runProgram(bin, args, {
    onLine,
    signal: abort,
  }).catch((e: unknown) => {
    known = null; // it cannot be started any more: the next job looks for it again
    throw e;
  });
  if (code !== 0) {
    throw new Error(`yt-dlp exit ${code ?? signal}: ${(stderr || stdout).slice(-300)}`);
  }
  return stdout;
}
