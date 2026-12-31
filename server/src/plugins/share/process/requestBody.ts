import path from 'node:path';
import { parseItemDetail } from '../pullPlan';
import { isProcessType, type ProcessRequestBody } from './types';

/** What may come with a request: nothing else reaches the library of the processing server. */
const EXTRA_FILES = /^(song\.json|[^/]+\.(jpe?g|png|webp|gif))$/i;
const RECORDING = /\.(mp3|m4a|wav|ogg|oga|flac|aac|opus|mp4|webm|mkv|mov|m4v|avi)$/i;

const text = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 300) : '');

/**
 * Reads a request of another server; returns an error text when anything in it is not as it must
 * be. File names are plain names of the song folder (no sub-folder, nothing hidden).
 */
export function parseProcessRequest(body: Record<string, unknown>): ProcessRequestBody | string {
  if (!isProcessType(body.type)) return 'This server does not know this kind of request.';
  // the same checks as for a pulled item: safe names, sizes, hashes, no name twice
  const detail = parseItemDetail({
    kind: 'song',
    id: 'request',
    bytes: 0,
    title: body.title,
    files: body.files,
  });
  if (typeof detail === 'string') return detail;
  const txtFile = text(body.txtFile);
  const recording = text(body.recording);
  const names = detail.files.map((f) => f.name);
  if (!/\.txt$/i.test(txtFile) || !names.includes(txtFile)) return 'The song file is missing.';
  if (!RECORDING.test(recording) || !names.includes(recording)) return 'The recording is missing.';
  const other = (name: string) => name !== txtFile && name !== recording && !EXTRA_FILES.test(name);
  if (names.some((name) => name !== path.posix.basename(name) || other(name))) {
    return 'The request has a file that does not belong to a song.';
  }
  return {
    type: body.type,
    title: text(body.title) || txtFile,
    artist: text(body.artist),
    folder: text(body.folder),
    txtFile,
    recording,
    files: detail.files.map(({ name, size, sha256 }) => ({ name, size, sha256 })),
  };
}
