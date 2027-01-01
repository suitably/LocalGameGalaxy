import { setTimeout as sleep } from 'node:timers/promises';
import { hostStore, type HostStore } from '../hosts';
import { openRememberedShare, PullError, UnreachableError, type RemoteShare } from '../pullClient';
import {
  Busy,
  cancelRequest,
  createRequest,
  RequestGone,
  requestStatus,
  SessionEnded,
  startRequest,
  uploadFile,
} from './client';
import { fetchStems } from './fetchStems';
import { separableSong, songUpload } from './localSong';
import { isEnded, TaskStore, type ProcessTask } from './tasks';
import type { ProcessRequestView } from './types';

export interface RunnerOptions {
  hosts?: HostStore;
  tasks?: TaskStore;
  /** Time between two questions about a waiting or running job (default 3 s). */
  pollMs?: number;
  /** Time before a server that did not answer is asked again (default 30 s). */
  retryMs?: number;
}

interface Running {
  task: ProcessTask;
  abort: AbortController;
  /** Ends the current pause early. */
  wake: AbortController;
  share: RemoteShare | null;
  /** How often the other server had forgotten the request. */
  gone: number;
}

/**
 * The asking side (ADR-0015 decision 4, scope `process`): one follow-up per song that sends it,
 * asks about its job until it ends and fetches the stems. A lost connection changes nothing: the
 * job goes on over there, and this server asks again, also after a restart.
 */
export class ProcessRunner {
  readonly hosts: HostStore;
  private readonly store: TaskStore;
  private readonly running = new Map<string, Running>();

  constructor(private readonly options: RunnerOptions = {}) {
    this.hosts = options.hosts ?? hostStore;
    this.store = options.tasks ?? new TaskStore();
  }

  list(): ProcessTask[] {
    const live = new Map([...this.running].map(([id, r]) => [id, r.task]));
    return this.store.list().map((t) => ({ ...(live.get(t.songId) ?? t) }));
  }

  /** Follows up what was open when the server stopped. */
  resume(): void {
    for (const task of this.store.list()) {
      if (!isEnded(task) && !this.running.has(task.songId)) this.follow(task);
    }
  }

  async start(songId: string, hostId: string): Promise<ProcessTask> {
    const host = this.hosts.get(hostId);
    if (!host) throw new PullError('This device is not remembered.');
    const { song } = await separableSong(songId);
    const open = this.running.get(song.id);
    if (open) return { ...open.task };
    const task: ProcessTask = {
      type: 'separate',
      songId: song.id,
      title: song.title,
      artist: song.artist,
      hostId,
      hostName: host.name,
      requestId: null,
      recordingHash: null,
      state: 'sending',
      unreachable: false,
      progress: 0,
      bytesDone: 0,
      bytesTotal: 0,
      error: null,
    };
    this.store.save(task);
    this.follow(task);
    return { ...task };
  }

  /** Cancels here at once when the other server has nothing of it, else as soon as it answers. */
  cancel(songId: string): ProcessTask {
    const task = this.list().find((t) => t.songId === songId);
    if (!task) throw new PullError('There is no request for this song.');
    if (isEnded(task)) return task;
    const open = this.running.get(songId);
    open?.abort.abort();
    this.running.delete(songId);
    const next: ProcessTask = {
      ...(open?.task ?? task),
      state: task.requestId ? 'cancelling' : 'cancelled',
      unreachable: false,
    };
    this.store.save(next);
    if (!isEnded(next)) this.follow(next);
    return { ...next };
  }

  /** Asks now instead of after the pause (the network changed, or somebody is waiting). */
  wake(): void {
    for (const open of this.running.values()) open.wake.abort();
  }

  /** Drops the ended request of a song from the list. */
  forget(songId: string): void {
    const task = this.store.list().find((t) => t.songId === songId);
    if (task && isEnded(task)) this.store.remove(songId);
  }

  /** Ends the follow-ups without changing them (shutdown, tests). */
  stop(): void {
    for (const open of this.running.values()) open.abort.abort();
    this.running.clear();
  }

  private follow(task: ProcessTask): void {
    const run: Running = {
      task,
      abort: new AbortController(),
      wake: new AbortController(),
      share: null,
      gone: 0,
    };
    this.running.set(task.songId, run);
    void this.loop(run).finally(() => {
      if (this.running.get(run.task.songId) === run) this.running.delete(run.task.songId);
    });
  }

  private update(run: Running, change: Partial<ProcessTask>): void {
    if (run.abort.signal.aborted) return;
    const before = run.task;
    run.task = { ...before, ...change };
    // progress alone is not worth a write
    const keys = ['state', 'requestId', 'unreachable', 'error', 'recordingHash'] as const;
    if (keys.some((key) => before[key] !== run.task[key])) this.store.save(run.task);
  }

  private async loop(run: Running): Promise<void> {
    const { signal } = run.abort;
    const { pollMs = 3000, retryMs = 30_000 } = this.options;
    while (!isEnded(run.task) && !signal.aborted) {
      let wait = pollMs;
      try {
        await this.step(run);
        this.update(run, { unreachable: false });
      } catch (e: unknown) {
        if (signal.aborted) return;
        if (e instanceof UnreachableError) {
          this.update(run, { unreachable: true });
          run.share = null;
          wait = retryMs;
        } else if (e instanceof SessionEnded && run.share) {
          run.share = null; // it restarted: the grant opens a new session
        } else if (e instanceof RequestGone && run.task.state !== 'cancelling' && run.gone < 2) {
          run.gone += 1;
          this.update(run, { requestId: null, state: 'sending' });
        } else {
          if (!(e instanceof PullError)) console.warn('[Share] Processing request failed:', e);
          const error = e instanceof PullError ? e.message : 'The request failed.';
          const state = run.task.state === 'cancelling' ? 'cancelled' : 'failed';
          this.update(run, { state, error, unreachable: false, busy: e instanceof Busy });
        }
      }
      if (isEnded(run.task)) continue;
      const until = AbortSignal.any([signal, run.wake.signal]);
      await sleep(wait, undefined, { signal: until }).catch(() => undefined);
      if (run.wake.signal.aborted) run.wake = new AbortController();
    }
  }

  private async share(run: Running): Promise<RemoteShare> {
    if (run.share && run.share.expiresAt > Date.now()) return run.share;
    const host = this.hosts.get(run.task.hostId);
    if (!host) throw new PullError('This device is not remembered any more.');
    run.share = await openRememberedShare(host.url, host);
    this.hosts.used(host.id, host.url);
    return run.share;
  }

  /** One question to the other server, and what follows from its answer. */
  private async step(run: Running): Promise<void> {
    const share = await this.share(run);
    const { requestId, state } = run.task;
    if (state === 'cancelling') {
      if (requestId) await cancelRequest(share, requestId);
      this.update(run, { state: 'cancelled' });
      return;
    }
    const view = requestId ? await requestStatus(share, requestId) : await this.ask(run, share);
    await this.apply(run, share, view);
  }

  private async ask(run: Running, share: RemoteShare): Promise<ProcessRequestView> {
    const { song, recording } = await separableSong(run.task.songId);
    const { body } = await songUpload(song, recording);
    const recordingHash = body.files.find((f) => f.name === recording.name)?.sha256 ?? null;
    run.abort.signal.throwIfAborted();
    const view = await createRequest(share, body);
    // cancelled while the answer was on its way: nobody else knows this request
    if (this.store.list().find((t) => t.songId === run.task.songId)?.state === 'cancelled') {
      await cancelRequest(share, view.id);
    }
    run.abort.signal.throwIfAborted();
    this.update(run, { requestId: view.id, recordingHash });
    return view;
  }

  private async apply(run: Running, share: RemoteShare, view: ProcessRequestView): Promise<void> {
    const { signal } = run.abort;
    if (view.state === 'upload') return this.send(run, share, view);
    if (view.state === 'queued' || view.state === 'running') {
      this.update(run, { state: view.state, progress: view.progress });
      return;
    }
    if (view.state === 'failed') {
      this.update(run, { state: 'failed', error: view.error ?? 'The separation failed.' });
      return;
    }
    if (view.state === 'cancelled') {
      this.update(run, { state: 'cancelled' });
      return;
    }
    if (!view.songId || !view.stems || !run.task.recordingHash) {
      throw new PullError('The other device sent an unreadable answer.');
    }
    this.update(run, { state: 'fetching', progress: 100 });
    await fetchStems(
      share,
      { songId: view.songId, stems: view.stems },
      { songId: run.task.songId, recordingHash: run.task.recordingHash },
      signal,
    );
    this.update(run, { state: 'done' });
  }

  private async send(run: Running, share: RemoteShare, view: ProcessRequestView): Promise<void> {
    const { signal } = run.abort;
    const { song, recording } = await separableSong(run.task.songId);
    const { body, files } = await songUpload(song, recording);
    // the other side expects what was announced; after a change the request starts anew
    const hash = body.files.find((f) => f.name === recording.name)?.sha256;
    if (hash !== run.task.recordingHash) {
      throw new PullError('The recording of this song was changed meanwhile.');
    }
    const wanted = files.filter((f) => view.missing.includes(f.name));
    let done = 0;
    this.update(run, {
      state: 'sending',
      bytesDone: 0,
      bytesTotal: wanted.reduce((sum, f) => sum + f.size, 0),
    });
    for (const file of wanted) {
      await uploadFile(share, view.id, file, {
        signal,
        onProgress: (bytes) => this.update(run, { bytesDone: done + bytes }),
      });
      done += file.size;
    }
    signal.throwIfAborted();
    await this.apply(run, share, await startRequest(share, view.id));
  }
}

export const processRunner = new ProcessRunner();
