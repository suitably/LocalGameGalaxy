import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { scanSongs, addOrUpdateSongInCache, parseSongFile, refreshSongFolder } from './scanner';
import { AI_JOB_DENIED, needsEditRight } from './aiJobRights';
import {
  clearSeparationFailure,
  removePartialSeparationOutputs,
  separationExitError,
  separationFailureOf,
  toolExitError,
  writeSeparationFailure,
} from './separationFailure';
import { isAudioOfOthers } from './folderAudio';
import { cancelJob, runCancellable } from './jobCancellation';
import { SEPARATOR_JOBS, persistJobs } from './jobStore';
import { alignSongTxt } from './lyricsAlignment';
import { findWrittenStems, readSeparationOutputs } from './separationOutput';
import { audioStamp, namedAudio } from './songAudio';
import { updateSongTxt } from './songTxtFile';
import { setHeaders } from './ultrastarTxt';
import { findVocalsFile } from './vocalsFile';
import { serverConfig } from '../../../config';
import { runProgram } from '../../../utils/runProgram';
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

async function runInstallJob(job: SeparatorJob, signal?: AbortSignal): Promise<void> {
  job.log.push('Starting installation...');
  job.progress = 10;

  const supportsBreak = await checkBreakSystemPackagesSupport();
  if (supportsBreak) {
    job.log.push('System-managed environment detected. Enabling --break-system-packages.');
  }

  const runPip = async (args: string[], endProgress: number): Promise<void> => {
    const { code, signal: exitSignal } = await runProgram(
      'pip3',
      supportsBreak ? [...args, '--break-system-packages'] : args,
      {
        signal,
        missingHint: 'The installation needs Python 3 with pip.',
        onLine: (line, stream) => {
          job.log.push(line);
          if (stream === 'stdout' && job.progress < endProgress) job.progress += 1;
        },
      },
    );
    if (code !== 0) throw toolExitError(`pip3 ${args.join(' ')}`, code, exitSignal);
    job.progress = endProgress;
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
      50,
    );

    job.log.push('Step 2/2: Installing audio-separator[cpu], whisper-timestamped and auditok...');
    // Whisper detects a language from the first 30 s. auditok cuts what has no voice before that,
    // else a long intro decides it (same set as in the Dockerfile).
    await runPip(
      [
        'install',
        '--default-timeout=1000',
        'audio-separator[cpu]',
        'whisper-timestamped',
        'auditok',
      ],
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

const ALIGNER_HINT = 'AI sync needs Python 3 with the package whisper-timestamped.';

/** Throws an error that says what is missing when `align_lyrics.py` cannot run on this computer. */
async function checkAlignerInstalled(abort?: AbortSignal): Promise<void> {
  const { code, signal, stderr } = await runProgram(
    'python3',
    ['-c', 'import whisper_timestamped'],
    { signal: abort, missingHint: ALIGNER_HINT },
  );
  if (signal) throw toolExitError('The check for whisper-timestamped', code, signal);
  if (code !== 0) {
    const reason = stderr.trim().split('\n').pop();
    throw new Error(
      `whisper-timestamped cannot be loaded on the server (${reason || `exit code ${code}`}). ${ALIGNER_HINT}`,
    );
  }
}

/** Runs `align_lyrics.py`, which rewrites the timings in `txtPath`; its output goes to the job log. */
async function runAligner(
  job: SeparatorJob,
  txtPath: string,
  audioPath: string,
  abort?: AbortSignal,
): Promise<void> {
  const { code, signal } = await runProgram(
    'python3',
    [getAlignLyricsScriptPath(), txtPath, audioPath],
    {
      signal: abort,
      missingHint: ALIGNER_HINT,
      onLine: (line, stream) => {
        const isDownload = ['%|', 'it/s', 'MiB/s'].some((mark) => line.includes(mark));
        job.log.push(stream === 'stdout' || isDownload ? line : `[Script Info] ${line}`);
        if (stream === 'stderr') return;
        if (line.includes('Whisper transcribed')) job.progress = 70;
        if (line.includes('matched')) job.progress = 85;
      },
    },
  );
  if (code !== 0) throw toolExitError('align_lyrics.py', code, signal);
}

const AUDIO_REPLACED =
  'The audio was replaced before the separation ended. Please separate it again.';

async function runFullSyncJob(job: SeparatorJob, signal?: AbortSignal): Promise<void> {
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
    const vocalsFile = await findVocalsFile(txtPath, job.vocalsFile);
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

    await checkAlignerInstalled(signal);
    job.progress = 40;
    job.log.push(
      `Running AI Forced Alignment with Whisper on: ${path.basename(targetAudioPath)}...`,
    );

    const vocalsPath = targetAudioPath;
    await alignSongTxt(txtPath, audioPath, (copyPath) =>
      runAligner(job, copyPath, vocalsPath, signal),
    );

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

/** Deletes what a separation wrote before it ended; nothing when it had not started yet. */
async function removePartialOutputs(
  { songDir, audioFile, log }: SeparatorJob,
  filesBefore: ReadonlySet<string> | null,
): Promise<void> {
  if (!songDir || !audioFile || !filesBefore) return;
  const removed = await removePartialSeparationOutputs(songDir, audioFile, filesBefore);
  if (removed.length > 0) log.push(`Removed partial output: ${removed.join(', ')}`);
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
  const { songDir } = job;
  if (!songDir || !fs.existsSync(songDir)) return;
  try {
    await removePartialOutputs(job, filesBefore);
    await writeSeparationFailure(songDir, job.failure);
    await refreshSongFolder(songDir);
  } catch (e: unknown) {
    job.log.push(`Could not record the failure: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Reads the song again: it may have got stems while the job waited in the queue. */
async function hasStemsByNow({ type, songDir, txtFile }: SeparatorJob): Promise<boolean> {
  if (!songDir || !txtFile) return false;
  return needsEditRight(type, await parseSongFile(path.join(songDir, txtFile)));
}

export async function runSeparatorJob(job: SeparatorJob, abort?: AbortSignal): Promise<void> {
  // folder content before audio-separator runs, to remove its partial output on failure
  let filesBefore: ReadonlySet<string> | null = null;
  try {
    job.status = 'running';

    if (job.type === 'install') {
      await runInstallJob(job, abort);
      return;
    }

    if (job.type === 'full-sync') {
      await runFullSyncJob(job, abort);
      return;
    }

    if (job.onlyFirstSeparation && (await hasStemsByNow(job))) {
      // no failed separation: the song keeps its stems and gets no mark
      job.error = AI_JOB_DENIED;
      job.log.push(`❌ ${AI_JOB_DENIED}`);
      job.status = 'error';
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
    if (txtFile && (await isAudioOfOthers(songDir, audioFile, txtFile))) {
      throw new Error(AUDIO_REPLACED);
    }

    const model = 'UVR-MDX-NET-Inst_HQ_3.onnx';
    const modelsDir = serverConfig.modelsDir;
    if (!fs.existsSync(modelsDir)) {
      fs.mkdirSync(modelsDir, { recursive: true });
    }
    job.log.push(`Model: ${model}`);
    job.log.push(`Models Directory: ${modelsDir}`);

    filesBefore = new Set(fs.readdirSync(songDir));
    const outputsBefore = await readSeparationOutputs(songDir, audioFile);
    const audioBefore = await audioStamp(audioPath);
    const namedBefore =
      txtPath && fs.existsSync(txtPath) ? namedAudio(fs.readFileSync(txtPath, 'utf-8')) : null;
    const { code, signal } = await runProgram(
      'audio-separator',
      [
        audioPath,
        '--model_filename',
        model,
        '--model_file_dir',
        modelsDir,
        '--output_dir',
        songDir,
        '--output_format',
        'mp3',
      ],
      {
        signal: abort,
        onLine: (line) => {
          job.log.push(line);
          if (line.includes('%')) job.progress = 50;
        },
      },
    );
    if (code !== 0) throw separationExitError(code, signal);

    // stems of the old recording must not take the place of one downloaded meanwhile (#1299)
    if ((await audioStamp(audioPath)) !== audioBefore) {
      throw new Error(AUDIO_REPLACED);
    }

    job.progress = 85;
    job.log.push('Separation complete. Finding output files...');

    const { instrumental: instrumentalFile, vocals: vocalsFile } = await findWrittenStems(
      songDir,
      audioFile,
      outputsBefore,
    );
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
    // a cancelled separation is no failure of the song, only its files go
    if (abort?.aborted) await removePartialOutputs(job, filesBefore);
    else await recordSeparationFailure(job, err, filesBefore);
    job.status = 'error';
  }
}

async function processSeparatorQueue(): Promise<void> {
  if (isSeparatorRunning || separatorQueue.length === 0) return;
  isSeparatorRunning = true;
  while (separatorQueue.length > 0) {
    const job = separatorQueue.shift();
    if (job) {
      // sets `running` before its first await
      const run = runCancellable(job.jobId, (signal) => runSeparatorJob(job, signal));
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

/** A waiting job does not run any more, a running one stops. */
export const cancelSeparatorJob = (jobId: string): void => cancelJob(separatorQueue, jobId);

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
