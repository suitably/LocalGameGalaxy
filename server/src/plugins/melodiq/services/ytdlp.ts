/**
 * yt-dlp binary management for the Melodiq plugin: find, install, run [ID: SERVER-MELODIQ-YTDLP]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { runProgram } from '../../../utils/runProgram';

function findYtDlpBin(): string | null {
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
    try {
      execFileSync(bin, ['--version'], { stdio: 'pipe', timeout: 4000 });
      return bin;
    } catch {
      // not found here
    }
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
      if (ok) {
        try {
          execFileSync(dest, ['--version'], { stdio: 'pipe', timeout: 4000 });
          job.log.push(`Successfully downloaded and verified yt-dlp at ${dest}`);
          return true;
        } catch {
          try {
            fs.unlinkSync(dest);
          } catch {
            // ignore
          }
        }
      }
    }
  }
  return false;
}

async function installYtDlp(job: { log: string[] }): Promise<boolean> {
  job.log.push('Attempting to install yt-dlp via pip3...');
  const args = ['install', '--user', '--break-system-packages', '--quiet', 'yt-dlp'];
  if ((await succeeds('pip3', args)) && findYtDlpBin()) return true;
  job.log.push('pip3 is missing or failed. Downloading yt-dlp binary from GitHub...');
  return downloadYtDlpBinary(job);
}

export const isYtDlpInstalled = (): boolean => findYtDlpBin() !== null;

/** yt-dlp is missing and whoever asked may not install programs on the host (#1736). */
export class YtDlpMissingError extends Error {
  override name = 'YtDlpMissingError';

  constructor() {
    super('yt-dlp is not installed on the server. A key with management rights can install it.');
  }
}

/** Path of yt-dlp; installs it first when it is missing and `mayInstallTools` is set. */
export async function ensureYtDlp(job: {
  log: string[];
  mayInstallTools?: boolean;
}): Promise<string> {
  let bin = findYtDlpBin();
  if (bin) return bin;
  if (!job.mayInstallTools) throw new YtDlpMissingError();
  job.log.push('yt-dlp not found. Installing...');
  const ok = await installYtDlp(job);
  if (!ok)
    throw new Error(
      'yt-dlp installation failed. Please install yt-dlp and ffmpeg manually on the host.',
    );
  bin = findYtDlpBin();
  if (!bin) throw new Error('yt-dlp installed but not found in PATH. Restart the server.');
  job.log.push('yt-dlp installed successfully.');
  return bin;
}

/** Runs yt-dlp and resolves with its stdout. Put `--` before an address or a search in `args`. */
export async function spawnYtDlp(
  bin: string,
  args: string[],
  onLine?: (line: string) => void,
  abort?: AbortSignal,
): Promise<string> {
  const { code, signal, stdout, stderr } = await runProgram(bin, args, { onLine, signal: abort });
  if (code !== 0) {
    throw new Error(`yt-dlp exit ${code ?? signal}: ${(stderr || stdout).slice(-300)}`);
  }
  return stdout;
}
