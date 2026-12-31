import { SEPARATOR_JOBS } from '../../../plugins/melodiq/services/jobStore';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache } from '../../../plugins/melodiq/services/scanner';
import type { ProcessRecord } from './records';
import { stemsOf } from './recording';
import { missingFiles } from './upload';
import type { ProcessRequestView } from './types';

const NO_STEMS = 'The separation ended without stems.';
const JOB_GONE = 'The separation job is gone on the other device.';

/** The state of a request, read from its job and its song. */
export function viewOf(record: ProcessRecord): ProcessRequestView {
  const view: ProcessRequestView = {
    id: record.id,
    state: 'failed',
    progress: 0,
    error: record.error,
    missing: [],
    songId: null,
    stems: null,
  };
  if (record.cancelled) return { ...view, state: 'cancelled' };
  if (record.error) return view;
  if (record.staging) {
    return { ...view, state: 'upload', missing: missingFiles(record.staging, record.body.files) };
  }
  const job = record.jobId ? SEPARATOR_JOBS.get(record.jobId) : undefined;
  // a running job writes its stems piece by piece: they count when it has ended
  if (job?.status === 'pending') return { ...view, state: 'queued' };
  if (job?.status === 'running') return { ...view, state: 'running', progress: job.progress };
  const song = getSongCache().find((s) => s.txtPath === record.txtPath);
  const stems = song ? stemsOf(song) : null;
  if (song && stems) return { ...view, state: 'done', progress: 100, songId: song.id, stems };
  if (job) return { ...view, error: job.error ?? NO_STEMS };
  return { ...view, error: record.jobId ? JOB_GONE : NO_STEMS };
}

export const isOpen = (record: ProcessRecord): boolean =>
  ['upload', 'queued', 'running'].includes(viewOf(record).state);
