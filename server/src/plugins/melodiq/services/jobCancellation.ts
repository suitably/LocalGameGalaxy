/**
 * Cancelling download and separator jobs (#1527) [ID: SERVER-MELODIQ-JOB-CANCEL]
 *
 * Each running job has an abort signal: `runProgram` stops the program it runs, and steps that
 * cannot be stopped are left alone (`untilCancelled`), so that the queue goes on with the next job.
 */
const running = new Map<string, AbortController>();

/** Runs a job with the signal that `cancelJob` aborts. */
export async function runCancellable(
  jobId: string,
  run: (signal: AbortSignal) => Promise<void>,
): Promise<void> {
  const controller = new AbortController();
  running.set(jobId, controller);
  try {
    await run(controller.signal);
  } finally {
    running.delete(jobId);
  }
}

/** Takes a waiting job out of its queue, or stops it when it runs. */
export function cancelJob(queue: { jobId: string }[], jobId: string): void {
  const index = queue.findIndex((job) => job.jobId === jobId);
  if (index >= 0) queue.splice(index, 1);
  running.get(jobId)?.abort(new Error('Cancelled'));
}

/** `work`, but rejects as soon as the job is cancelled; the work itself runs on unnoticed. */
export function untilCancelled<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const cancelled = () => reject(signal.reason);
    if (signal.aborted) cancelled();
    signal.addEventListener('abort', cancelled, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancelled));
  });
}
