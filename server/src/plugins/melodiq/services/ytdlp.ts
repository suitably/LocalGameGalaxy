/**
 * yt-dlp binary management for the Melodiq plugin: find, install, run [ID: SERVER-MELODIQ-YTDLP]
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { runProgram } from '../../../utils/runProgram';
import { melodiqStateDir } from './stateDir';

/** Programs the server installed itself, in a folder only its own user may write to (#1538). */
const toolsDir = (): string => path.join(melodiqStateDir(), 'tools');

function findYtDlpBin(): string | null {
  const candidates = [
    'yt-dlp',
    path.join(__dirname, '../../../../yt-dlp'),
    path.join(process.cwd(), 'yt-dlp'),
    path.join(toolsDir(), 'yt-dlp'),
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

const RELEASE_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';

/** A download that stalls ends by itself, else it blocks the job queue (#1492). */
const CURL_LIMITS = ['--connect-timeout', '15', '--max-time', '300'];
const WGET_LIMITS = ['--timeout=30', '--tries=2'];

const fetchFile = async (url: string, dest: string): Promise<boolean> =>
  (await succeeds('curl', [...CURL_LIMITS, '-fL', url, '-o', dest])) ||
  (await succeeds('wget', [...WGET_LIMITS, url, '-O', dest]));

/** The SHA-256 of `asset` in the text of a release's `SHA2-256SUMS`; null when it is not listed. */
function checksumOf(sums: string, asset: string): string | null {
  for (const line of sums.split('\n')) {
    const [hash, name] = line.trim().split(/\s+\*?/);
    if (name === asset && /^[0-9a-f]{64}$/i.test(hash)) return hash.toLowerCase();
  }
  return null;
}

/**
 * Downloads yt-dlp from its newest GitHub release into `toolsDir()`. A file is made executable and
 * started only when its checksum is the one the release names.
 */
async function downloadYtDlpBinary(job: { log: string[] }): Promise<boolean> {
  const dir = toolsDir();
  const dest = path.join(dir, 'yt-dlp');
  const part = `${dest}.part`;
  const sumsFile = path.join(dir, 'SHA2-256SUMS');
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.chmodSync(dir, 0o700); // also a folder that was there before
    if (!(await fetchFile(`${RELEASE_URL}/SHA2-256SUMS`, sumsFile))) {
      job.log.push('The checksums of the yt-dlp release could not be downloaded.');
      return false;
    }
    const sums = fs.readFileSync(sumsFile, 'utf-8');
    for (const asset of ['yt-dlp', 'yt-dlp_linux']) {
      const url = `${RELEASE_URL}/${asset}`;
      job.log.push(`Downloading ${url} to ${dest}...`);
      if (!(await fetchFile(url, part))) continue;
      const hash = crypto.createHash('sha256').update(fs.readFileSync(part)).digest('hex');
      if (hash !== checksumOf(sums, asset)) {
        job.log.push(`❌ ${asset} does not have the checksum of the release and is not used.`);
        continue;
      }
      fs.chmodSync(part, 0o700);
      fs.renameSync(part, dest);
      try {
        execFileSync(dest, ['--version'], { stdio: 'pipe', timeout: 4000 });
        job.log.push(`Installed yt-dlp at ${dest}`);
        console.log(`[Melodiq] Installed yt-dlp from its GitHub release at ${dest}`);
        return true;
      } catch {
        fs.rmSync(dest, { force: true }); // does not run here, e.g. no Python for the first one
      }
    }
  } catch (e) {
    job.log.push(`yt-dlp could not be stored: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    for (const file of [part, sumsFile]) fs.rmSync(file, { force: true });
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

/** Runs yt-dlp and resolves with its stdout. */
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
