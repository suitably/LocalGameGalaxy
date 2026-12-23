import fs from 'node:fs';
import path from 'node:path';
import { spawn, exec } from 'node:child_process';
import { scanSongs, addOrUpdateSongInCache, refreshSongFolder } from './scanner';
import {
  clearSeparationFailure,
  removePartialSeparationOutputs,
  separationExitError,
  separationFailureOf,
  toolExitError,
  writeSeparationFailure,
} from './separationFailure';
import { SEPARATOR_JOBS, persistJobs } from './jobStore';
import { alignSongTxt } from './lyricsAlignment';
import { audioStamp, namedAudio } from './songAudio';
import { updateSongTxt } from './songTxtFile';
import { setHeaders } from './ultrastarTxt';
import { serverConfig } from '../../../config';
import type { SeparatorJob } from '../../../core/types';

const separatorQueue: SeparatorJob[] = [];
let isSeparatorRunning = false;

function getAlignLyricsScriptPath(): string {
  const candidates = [
    path.resolve(__dirname, '../../scripts/align_lyrics.py'),
    path.resolve(__dirname, '../../../scripts/align_lyrics.py'),
    path.resolve(__dirname, '../../../../src/scripts/align_lyrics.py'),
    path.resolve(process.cwd(), 'src/scripts/align_lyrics.py'),
    path.resolve(process.cwd(), 'scripts/align_lyrics.py'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return path.resolve(process.cwd(), 'src/scripts/align_lyrics.py');
}

export async function checkIsInstalled(): Promise<boolean> {
  return new Promise((resolve) => {
    exec('audio-separator --version', (error) => {
      if (error) {
        resolve(false);
      } else {
        exec('python3 -c "import whisper_timestamped"', (err) => {
          if (err) resolve(false);
          else resolve(true);
        });
      }
    });
  });
}

async function checkBreakSystemPackagesSupport(): Promise<boolean> {
  return new Promise((resolve) => {
    exec('pip3 install --help', (err, stdout) => {
      if (!err && stdout.includes('--break-system-packages')) {
        resolve(true);
      } else {
        resolve(false);
      }
    });
  });
}

async function runInstallJob(job: SeparatorJob): Promise<void> {
  job.log.push('Starting installation...');
  job.progress = 10;

  const supportsBreak = await checkBreakSystemPackagesSupport();
  if (supportsBreak) {
    job.log.push('System-managed environment detected. Enabling --break-system-packages.');
  }

  const runPip = (args: string[], _startProgress: number, endProgress: number): Promise<void> => {
    return new Promise((resolve, reject) => {
      const finalArgs = [...args];
      if (supportsBreak) {
        finalArgs.push('--break-system-packages');
      }

      const cmd = spawn('pip3', finalArgs);

      cmd.stdout.on('data', (data: Buffer) => {
        const lines = data.toString().split('\n');
        for (const line of lines) {
          if (line.trim()) job.log.push(line.trim());
        }
        if (job.progress < endProgress) {
          job.progress += 1;
        }
      });

      cmd.stderr.on('data', (data: Buffer) => {
        const lines = data.toString().split('\n');
        for (const line of lines) {
          if (line.trim()) job.log.push(line.trim());
        }
      });

      cmd.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`pip3 ${args.join(' ')} failed with code ${code}`));
        } else {
          job.progress = endProgress;
          resolve();
        }
      });
    });
  };

  try {
    job.log.push(
      'Step 1/2: Installing CPU-only PyTorch dependencies (saves >1GB by avoiding CUDA)...',
    );
    await runPip(
      [
        'install',
        '--default-timeout=1000',
        'torch',
        'torchvision',
        'torchaudio',
        '--index-url',
        'https://download.pytorch.org/whl/cpu',
      ],
      10,
      50,
    );

    job.log.push('Step 2/2: Installing audio-separator[cpu] and whisper-timestamped...');
    await runPip(
      ['install', '--default-timeout=1000', 'audio-separator[cpu]', 'whisper-timestamped'],
      50,
      95,
    );

    job.progress = 100;
    job.status = 'done';
    job.log.push('Installation complete!');
  } catch (err: unknown) {
    job.status = 'error';
    const msg = err instanceof Error ? err.message : String(err);
    job.error = msg;
    job.log.push(`❌ Installation failed: ${msg}`);
  }
}

function findVocalsFile(
  songDir: string,
  txtPath?: string | null,
  explicitVocals?: string | null,
): string | null {
  if (!songDir || !fs.existsSync(songDir)) return null;

  if (explicitVocals) {
    const explicitPath = path.isAbsolute(explicitVocals)
      ? explicitVocals
      : path.join(songDir, explicitVocals);
    if (fs.existsSync(explicitPath)) return path.basename(explicitPath);
  }

  if (txtPath && fs.existsSync(txtPath)) {
    try {
      const content = fs.readFileSync(txtPath, 'utf-8');
      const lines = content.split('\n');
      for (const line of lines) {
        if (line.trim().toUpperCase().startsWith('#VOCALS:')) {
          const vocName = line.split(':')[1]?.trim();
          if (vocName && fs.existsSync(path.join(songDir, vocName))) {
            return vocName;
          }
        }
      }
    } catch {
      // ignore
    }
  }

  try {
    const files = fs.readdirSync(songDir);
    const supportedExts = ['.mp3', '.m4a', '.wav', '.ogg', '.flac', '.aac', '.opus'];
    const vFile = files.find((f) => {
      const lower = f.toLowerCase();
      return lower.includes('vocals') && supportedExts.some((ext) => lower.endsWith(ext));
    });
    if (vFile) return vFile;
  } catch {
    // ignore
  }

  return null;
}

/** Runs `align_lyrics.py`, which rewrites the timings in `txtPath`; its output goes to the job log. */
function runAligner(job: SeparatorJob, txtPath: string, audioPath: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const cmd = spawn('python3', [getAlignLyricsScriptPath(), txtPath, audioPath]);

    cmd.stdout.on('data', (data: Buffer) => {
      const lines = data.toString().split('\n');
      for (const line of lines) {
        if (line.trim()) {
          job.log.push(line.trim());
          if (line.includes('Whisper transcribed')) job.progress = 70;
          if (line.includes('matched')) job.progress = 85;
        }
      }
    });

    cmd.stderr.on('data', (data: Buffer) => {
      const lines = data.toString().split('\n');
      for (const line of lines) {
        if (line.trim()) {
          if (line.includes('%|') || line.includes('it/s') || line.includes('MiB/s')) {
            job.log.push(line.trim());
          } else {
            job.log.push(`[Script Info] ${line.trim()}`);
          }
        }
      }
    });

    cmd.on('error', reject);
    cmd.on('close', (code, signal) => {
      if (code !== 0) reject(toolExitError('align_lyrics.py', code, signal));
      else resolve();
    });
  });
}

const AUDIO_REPLACED = 'The audio was replaced during the separation. Please separate it again.';

async function runFullSyncJob(job: SeparatorJob): Promise<void> {
  try {
    job.status = 'running';
    const { songDir, audioFile, txtFile, safeName } = job;

    job.log.push(`Full AI Syncing ${safeName}...`);
    job.progress = 5;

    if (!songDir || !audioFile) {
      throw new Error('songDir and audioFile required for full sync.');
    }

    const txtPath = txtFile ? path.join(songDir, txtFile) : null;
    if (!txtPath || !fs.existsSync(txtPath)) {
      throw new Error(`Text file not found: ${txtPath}`);
    }

    const audioPath = path.join(songDir, audioFile);
    if (!fs.existsSync(audioPath)) {
      throw new Error(`Audio file not found: ${audioPath}`);
    }

    // 1. Check for existing separated vocals file
    const vocalsFile = findVocalsFile(songDir, txtPath, job.vocalsFile);
    let targetAudioPath: string | null = null;

    if (vocalsFile) {
      job.log.push(`Found separated vocals track: ${vocalsFile}. Using for AI alignment.`);
      targetAudioPath = path.join(songDir, vocalsFile);
      job.progress = 30;
    } else {
      job.log.push(
        `No separated vocals stem found. Using master audio track for AI lyrics alignment: ${audioFile}`,
      );
      targetAudioPath = audioPath;
      job.progress = 30;
    }

    if (!targetAudioPath || !fs.existsSync(targetAudioPath)) {
      throw new Error(`Target audio file for alignment not found: ${targetAudioPath}`);
    }

    job.progress = 40;
    job.log.push(
      `Running AI Forced Alignment with Whisper on: ${path.basename(targetAudioPath)}...`,
    );

    const vocalsPath = targetAudioPath;
    await alignSongTxt(txtPath, audioPath, (copyPath) => runAligner(job, copyPath, vocalsPath));

    job.log.push('Successfully aligned lyrics!');
    try {
      if (txtPath && fs.existsSync(txtPath)) {
        await addOrUpdateSongInCache(txtPath);
      }
    } catch {
      // ignore
    }
    // done only now, so a client polling the status reads the new song with it
    job.progress = 100;
    job.status = 'done';

    setTimeout(scanSongs, 1000);
  } catch (err: unknown) {
    job.status = 'error';
    const msg = err instanceof Error ? err.message : String(err);
    job.error = msg;
    job.log.push(`❌ ${msg}`);
  }
}

/**
 * After a failed separation (#944): deletes the run's partial outputs, stores the failure in the
 * song folder (the song shows it with a retry) and re-reads the folder into the song cache.
 * Sets `job.failure` before its first `await`. Without `filesBefore` no file is deleted.
 */
export async function recordSeparationFailure(
  job: SeparatorJob,
  err: unknown,
  filesBefore: ReadonlySet<string> | null,
): Promise<void> {
  if (job.type !== 'separate') return;
  job.failure = separationFailureOf(err);
  const { songDir, audioFile } = job;
  if (!songDir || !fs.existsSync(songDir)) return;
  try {
    if (audioFile && filesBefore) {
      const removed = await removePartialSeparationOutputs(songDir, audioFile, filesBefore);
      if (removed.length > 0) job.log.push(`Removed partial output: ${removed.join(', ')}`);
    }
    await writeSeparationFailure(songDir, job.failure);
    await refreshSongFolder(songDir);
  } catch (e: unknown) {
    job.log.push(`Could not record the failure: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export async function runSeparatorJob(job: SeparatorJob): Promise<void> {
  // folder content before audio-separator runs, to remove its partial output on failure
  let filesBefore: ReadonlySet<string> | null = null;
  try {
    job.status = 'running';

    if (job.type === 'install') {
      await runInstallJob(job);
      return;
    }

    if (job.type === 'full-sync') {
      await runFullSyncJob(job);
      return;
    }

    const { songDir, audioFile, txtFile, safeName } = job;
    job.log.push(`Separating vocals for ${safeName}...`);
    job.progress = 5;

    if (!songDir || !audioFile) {
      throw new Error('songDir and audioFile required for separation.');
    }

    const isInstalled = await checkIsInstalled();
    if (!isInstalled) {
      throw new Error('audio-separator is not installed. Please click "Install Tool" first.');
    }

    const audioPath = path.join(songDir, audioFile);
    const txtPath = txtFile ? path.join(songDir, txtFile) : null;

    if (!fs.existsSync(audioPath)) {
      throw new Error(`Audio file not found: ${audioPath}`);
    }

    const model = 'UVR-MDX-NET-Inst_HQ_3.onnx';
    const modelsDir = serverConfig.modelsDir;
    if (!fs.existsSync(modelsDir)) {
      fs.mkdirSync(modelsDir, { recursive: true });
    }
    job.log.push(`Model: ${model}`);
    job.log.push(`Models Directory: ${modelsDir}`);

    filesBefore = new Set(fs.readdirSync(songDir));
    const audioBefore = await audioStamp(audioPath);
    const namedBefore =
      txtPath && fs.existsSync(txtPath) ? namedAudio(fs.readFileSync(txtPath, 'utf-8')) : null;
    await new Promise<void>((resolve, reject) => {
      const cmd = spawn('audio-separator', [
        audioPath,
        '--model_filename',
        model,
        '--model_file_dir',
        modelsDir,
        '--output_dir',
        songDir,
        '--output_format',
        'mp3',
      ]);

      cmd.stdout.on('data', (data: Buffer) => {
        const lines = data.toString().split('\n');
        for (const line of lines) {
          if (line.trim()) {
            job.log.push(line.trim());
            if (line.includes('%')) job.progress = 50;
          }
        }
      });

      cmd.stderr.on('data', (data: Buffer) => {
        const lines = data.toString().split('\n');
        for (const line of lines) {
          if (line.trim()) {
            job.log.push(line.trim());
            if (line.includes('%')) job.progress = 50;
          }
        }
      });

      cmd.on('error', reject);
      cmd.on('close', (code, signal) => {
        if (code !== 0) reject(separationExitError(code, signal));
        else resolve();
      });
    });

    // stems of the old recording must not take the place of one downloaded meanwhile (#1299)
    if ((await audioStamp(audioPath)) !== audioBefore) {
      throw new Error(AUDIO_REPLACED);
    }

    job.progress = 85;
    job.log.push('Separation complete. Finding output files...');

    const files = fs.readdirSync(songDir);
    let instrumentalFile: string | null = null;
    let vocalsFile: string | null = null;

    for (const f of files) {
      if (f.endsWith('.mp3') && f !== path.basename(audioPath)) {
        if (f.includes('Instrumental')) instrumentalFile = f;
        if (f.includes('Vocals')) vocalsFile = f;
      }
    }

    if (!instrumentalFile || !vocalsFile) {
      throw new Error('Could not locate output (Instrumental/Vocals) MP3s.');
    }

    job.log.push(`Found outputs: ${instrumentalFile}, ${vocalsFile}`);

    if (txtPath && fs.existsSync(txtPath)) {
      job.log.push('Patching .txt file...');
      const stems = {
        ORIGINALAUDIO: null,
        MP3: instrumentalFile,
        VOCALS: vocalsFile,
        INSTRUMENTAL: instrumentalFile,
        ORIGINAL: path.basename(audioPath),
      };
      await updateSongTxt(txtPath, (current) => {
        if (current === null) throw new Error('The song file is gone');
        if (namedBefore !== null && namedAudio(current) !== namedBefore) {
          throw new Error(AUDIO_REPLACED);
        }
        return setHeaders(current, stems);
      });
      job.log.push('.txt patched successfully.');
    }
    await clearSeparationFailure(songDir);

    try {
      if (txtPath && fs.existsSync(txtPath)) {
        await addOrUpdateSongInCache(txtPath);
      }
    } catch {
      // ignore
    }
    // done only now, so a client polling the status reads the new song with it
    job.progress = 100;
    job.status = 'done';

    setTimeout(scanSongs, 1000);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    job.error = msg;
    job.log.push(`❌ ${msg}`);
    await recordSeparationFailure(job, err, filesBefore);
    job.status = 'error';
  }
}

async function processSeparatorQueue(): Promise<void> {
  if (isSeparatorRunning || separatorQueue.length === 0) return;
  isSeparatorRunning = true;
  while (separatorQueue.length > 0) {
    const job = separatorQueue.shift();
    if (job) {
      const run = runSeparatorJob(job); // sets `running` before its first await
      persistJobs();
      try {
        await run;
      } catch (e) {
        console.error('Separator job failed:', e);
      }
      persistJobs();
    }
  }
  isSeparatorRunning = false;
}

/** Lists and queues the jobs, saves the queue once and starts it if it is idle. */
export function enqueueSeparatorJobs(jobs: SeparatorJob[]): void {
  if (jobs.length === 0) return;
  for (const job of jobs) {
    SEPARATOR_JOBS.set(job.jobId, job);
    separatorQueue.push(job);
  }
  persistJobs();
  processSeparatorQueue().catch((e: unknown) =>
    console.error('[Separator] Queue processing failed:', e),
  );
}
