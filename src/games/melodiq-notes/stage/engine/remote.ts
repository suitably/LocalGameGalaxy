/**
 * Players on their own device (pults) on the stage engine [ID: GAME-MELODIQ-NOTES-STAGE-REMOTE]
 *
 * A pult judges its player; the stage seats it, shows what it plays and merges its judgements.
 */
import { applyJudged, mergeRemoteSeats } from '../../pult/logic/remoteHits';
import type {
  JudgedMark,
  PultInput,
  PultMember,
  PultScore,
  StageClock,
} from '../../pult/logic/protocol';
import { lowerBound } from '../logic/charts';
import { pendingNotes } from '../logic/judging';
import { flashLane, showVoice } from './input';
import { createPlayers, MAX_PLAYERS } from './players';
import type { StageEngine } from './StageEngine';
import type { PlayerSeat, StagePlayer } from './types';

const sameSeat = (a: PlayerSeat, b: PlayerSeat) =>
  a.partId === b.partId && a.inst === b.inst && a.remoteId === b.remoteId;

/**
 * Seats the pults in the room (see mergeRemoteSeats). Between songs the stage starts over; during
 * a song the other players keep their progress and a new pult plays from the current beat.
 */
export function seatRemotes(e: StageEngine, members: PultMember[]) {
  const song = e.song;
  if (!song) return;
  const next = mergeRemoteSeats(e.seats, members, MAX_PLAYERS);
  if (JSON.stringify(next) === JSON.stringify(e.seats)) return;
  if (e.state === 'idle' || e.state === 'done') {
    e.seats = next;
    return e.reset();
  }
  const kept = new Map<PlayerSeat, StagePlayer>();
  e.seats.forEach((s, i) => {
    const p = e.players[i];
    const same = next.find((n) => sameSeat(n, s));
    if (p && same) kept.set(same, p);
  });
  e.seats = next;
  e.players = next.flatMap((seat, i) => {
    const old = kept.get(seat);
    const p = old ?? createPlayers(song, [seat], e.sections.length, e.startBeat, e.drumOptions)[0];
    if (!p) return [];
    if (!old) {
      p.missIdx = lowerBound(p.notes, e.beat);
      // notes went by before this player sat down
      p.partial = p.missIdx > 0;
    }
    p.no = i + 1;
    p.name = seat.name;
    return [p];
  });
  if (e.mode === 'learn' && e.players.length > 1) e.mode = 'practice';
  if (!e.focus || !e.players.includes(e.focus))
    e.focus = e.players.find((p) => !p.remoteId) ?? null;
  // the band plays the parts nobody plays, which just changed
  e.setBand(e.band);
}

const lastBatch = new WeakMap<StagePlayer, { session?: string; seq: number }>();

/**
 * A pult's batch of judgements; ignored when it is of an earlier pass or came out of order. A new
 * `session` is a pult that restarted (page reload): its `seq` and totals begin again (#1623).
 */
export function applyRemoteJudged(
  e: StageEngine,
  remoteId: string,
  batch: { session?: string; seq: number; pass?: number; marks: JudgedMark[]; score: PultScore },
) {
  if (batch.pass !== undefined && batch.pass !== e.pass) return;
  const p = e.players.find((x) => x.remoteId === remoteId);
  if (!p) return;
  const last = lastBatch.get(p);
  if (last && last.session !== batch.session) p.partial = true;
  else if (last && batch.seq <= last.seq) return;
  lastBatch.set(p, { session: batch.session, seq: batch.seq });
  if (applyJudged(p, batch.marks, batch.score, e.judge)) e.notifyLive();
}

/**
 * Learn mode: the beat of the note a pult's player has to play next. A pult that restarted goes on
 * there instead of asking for the notes the stage already has (#1623).
 */
export function openBeatOf(e: StageEngine, remoteId: string): number | undefined {
  const p = e.mode === 'learn' ? e.players.find((x) => x.remoteId === remoteId) : undefined;
  return p && pendingNotes(p.notes, e.loop, p.instrument.view === 'pitch')[0]?.t;
}

/** What a pult's player played, for the stage's display only (key flashes, sung pitch). */
export function showRemoteInput(e: StageEngine, remoteId: string, input: PultInput) {
  const p = e.players.find((x) => x.remoteId === remoteId);
  if (!p) return;
  if (input.kind === 'voice') {
    showVoice(e, p, input.pitch ?? p.voice.pitch, input.pitch !== null);
    return;
  }
  flashLane(e, p, input.lane);
}

/** The transport a pult follows; `rate` is 0 while the beat stands (paused, learn mode waiting). */
export function stageClockOf(e: StageEngine, songKey: string, at: number): StageClock {
  const moving = e.state === 'playing' && !e.waitingFor;
  return {
    songKey,
    at,
    beat: e.beat,
    startBeat: e.startBeat,
    rate: moving ? 1 / e.secPerBeat(Math.max(0, e.beat)) : 0,
    play: e.state,
    mode: e.mode,
    loop: e.loop,
    pass: e.pass,
  };
}
