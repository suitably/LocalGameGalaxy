import { describe, expect, it } from 'vitest';
import type { SungSegment } from '../gameplay/PitchVisualizer';
import type { PassivePlayerState } from '../types';
import {
  applySungSegments,
  buildHostState,
  createHostStateReceiver,
  createSegmentDeltaEncoder,
  hostStopState,
  materializeHostState,
  createStateStream,
  shouldRenderTvState,
  TV_KEYFRAME_MS,
  TV_RENDER_REFRESH_MS,
} from './hostStateStream';

const seg = (noteIndex: number, startBeat: number, endBeat: number): SungSegment =>
  ({ noteIndex, startBeat, endBeat, trackIndex: 0 }) as SungSegment;

const player = (sungSegments: Record<number, SungSegment[]>): PassivePlayerState => ({
  id: 'p1',
  name: 'P1',
  hue: 0,
  score: 0,
  trackScores: {},
  currentPitch: null,
  activeSegments: {},
  sungSegments,
  combo: 0,
  lastHit: null,
});

describe('createSegmentDeltaEncoder', () => {
  it('sends everything first, then only changed notes, then a keyframe', () => {
    const enc = createSegmentDeltaEncoder();
    const segments: Record<number, SungSegment[]> = { 0: [seg(0, 0, 1)], 1: [seg(1, 2, 3)] };

    const first = enc.encode({ players: [player(segments)] }, 0).players![0];
    expect(Object.keys(first.sungSegments!)).toEqual(['0', '1']);
    expect(first.sungSegmentsDelta).toBe(false);

    const unchanged = enc.encode({ players: [player(segments)] }, 33).players![0];
    expect(unchanged.sungSegments).toEqual({});
    expect(unchanged.sungSegmentsDelta).toBe(true);

    segments[1][0].endBeat = 4; // the running segment grows
    segments[2] = [seg(2, 5, 5)];
    const delta = enc.encode({ players: [player(segments)] }, 66).players![0];
    expect(Object.keys(delta.sungSegments!)).toEqual(['1', '2']);

    const key = enc.encode({ players: [player(segments)] }, TV_KEYFRAME_MS).players![0];
    expect(Object.keys(key.sungSegments!)).toEqual(['0', '1', '2']);
    expect(key.sungSegmentsDelta).toBe(false);
  });

  it('sends a player in full when its notes shrink (new song)', () => {
    const enc = createSegmentDeltaEncoder();
    enc.encode({ players: [player({ 0: [seg(0, 0, 1)], 1: [seg(1, 2, 3)] })] }, 0);
    const shrunk = enc.encode({ players: [player({ 0: [seg(0, 0, 1)] })] }, 33).players![0];
    expect(shrunk.sungSegmentsDelta).toBe(false);
    expect(Object.keys(shrunk.sungSegments!)).toEqual(['0']);
  });

  it('does not change the input state', () => {
    const enc = createSegmentDeltaEncoder();
    const state = { players: [player({ 0: [seg(0, 0, 1)] })] };
    enc.encode(state, 0);
    enc.encode(state, 10);
    expect(Object.keys(state.players[0].sungSegments!)).toEqual(['0']);
    expect(state.players[0].sungSegmentsDelta).toBeUndefined();
  });

  it('round-trips through applySungSegments', () => {
    const enc = createSegmentDeltaEncoder();
    const segments: Record<number, SungSegment[]> = { 0: [seg(0, 0, 1)] };
    let tv: Record<number, SungSegment[]> | null = null;
    const step = (now: number) => {
      const p = enc.encode({ players: [player(segments)] }, now).players![0];
      tv = applySungSegments(tv, p.sungSegments!, p.sungSegmentsDelta);
    };
    step(0);
    segments[1] = [seg(1, 2, 3)];
    step(33);
    segments[1].push(seg(1, 3.5, 4));
    step(66);
    expect(tv).toEqual(segments);
  });
});

describe('shouldRenderTvState', () => {
  const base = { isPlaying: true, activeSongId: 's', currentTime: 1, players: [player({})] };

  it('skips renders for clock-only changes', () => {
    expect(shouldRenderTvState(base, { ...base, currentTime: 1.03 }, 33)).toBe(false);
  });

  it('renders on visible changes, new singers, the first state and the refresh interval', () => {
    expect(shouldRenderTvState(null, base, 0)).toBe(true);
    expect(shouldRenderTvState(base, { ...base, isPlaying: false }, 33)).toBe(true);
    expect(shouldRenderTvState(base, { ...base, activeSongId: 't' }, 33)).toBe(true);
    expect(shouldRenderTvState(base, { ...base, players: [] }, 33)).toBe(true);
    expect(shouldRenderTvState(base, { ...base, currentTime: 2 }, TV_RENDER_REFRESH_MS)).toBe(true);
  });
});

describe('createStateStream', () => {
  it('throttles to the interval but never drops a play/stop change', () => {
    const stream = createStateStream(33);
    const at = (isPlaying: boolean, now: number) =>
      stream.next(isPlaying, now, () => ({ isPlaying }));
    expect(at(true, 0)).not.toBeNull();
    expect(at(true, 10)).toBeNull();
    expect(at(false, 12)).not.toBeNull();
    expect(at(false, 20)).toBeNull();
    expect(at(false, 50)).not.toBeNull();
  });

  it('never drops a forced state (the stop state)', () => {
    const stream = createStateStream(33);
    stream.next(false, 0, () => ({ isPlaying: false }));
    expect(stream.next(false, 5, () => ({ isPlaying: false }))).toBeNull();
    expect(stream.next(false, 6, () => hostStopState(), true)).toEqual(hostStopState());
  });

  it('builds the state only when it sends', () => {
    const stream = createStateStream(33);
    let builds = 0;
    const build = () => {
      builds += 1;
      return { isPlaying: true };
    };
    stream.next(true, 0, build);
    stream.next(true, 10, build);
    stream.next(true, 20, build);
    expect(builds).toBe(1);
  });
});

describe('buildHostState', () => {
  const song = { id: 's1', title: 'Song', artist: 'Band' };
  const report = { isPlaying: true, currentTime: 12, duration: 100, progress: 12 };

  it('adds the song, the consent and the session flags', () => {
    expect(buildHostState(report, song, { isFinished: true }, 'granted')).toEqual({
      ...report,
      isFinished: true,
      isPausedForScore: false,
      activeSongId: 's1',
      activeSong: { id: 's1', title: 'Song', artist: 'Band' },
      youTubeConsent: 'granted',
    });
  });

  it('sends both flags as false before the session mounted', () => {
    const state = buildHostState(report, song, null, 'unset');
    expect(state.isFinished).toBe(false);
    expect(state.isPausedForScore).toBe(false);
  });

  it('sends no flags without a session (client mode)', () => {
    const state = buildHostState(report, song, undefined, 'denied');
    expect('isFinished' in state).toBe(false);
    expect('isPausedForScore' in state).toBe(false);
    expect(state.youTubeConsent).toBe('denied');
  });

  it('keeps the players lazy until the state is materialized', () => {
    let calls = 0;
    const getPlayers = () => {
      calls += 1;
      return [player({})];
    };
    const state = buildHostState({ ...report, getPlayers }, song, null, 'granted');
    expect(calls).toBe(0);
    const built = materializeHostState(state);
    expect(calls).toBe(1);
    expect(built.players).toHaveLength(1);
    expect('getPlayers' in built).toBe(false);
  });
});

describe('hostStopState', () => {
  it('names no song and no players', () => {
    expect(hostStopState()).toEqual({
      isPlaying: false,
      currentTime: 0,
      activeSongId: null,
      players: [],
    });
    expect(materializeHostState(hostStopState()).players).toEqual([]);
  });
});

describe('createHostStateReceiver', () => {
  const playing = { isPlaying: true, activeSongId: 'a', players: [player({})] };
  const nothing = { playingChanged: false, songChanged: false };

  it('reports the first state as a change only when it differs from "no song, not playing"', () => {
    expect(createHostStateReceiver().receive(playing, 0)).toEqual({
      render: true,
      playingChanged: true,
      isPlaying: true,
      songChanged: true,
      activeSongId: 'a',
    });
    expect(createHostStateReceiver().receive(hostStopState(), 0)).toEqual({
      render: true,
      ...nothing,
      isPlaying: false,
      activeSongId: null,
    });
  });

  it('reports play to pause once', () => {
    const receiver = createHostStateReceiver();
    receiver.receive(playing, 0);
    const paused = { ...playing, isPlaying: false };
    expect(receiver.receive(paused, 10)).toMatchObject({
      render: true,
      playingChanged: true,
      isPlaying: false,
      songChanged: false,
    });
    expect(receiver.receive(paused, 20)).toMatchObject({ render: false, ...nothing });
  });

  it('reports a new song and a cleared song', () => {
    const receiver = createHostStateReceiver();
    receiver.receive(playing, 0);
    expect(receiver.receive({ ...playing, activeSongId: 'b' }, 10)).toMatchObject({
      render: true,
      playingChanged: false,
      songChanged: true,
      activeSongId: 'b',
    });
    expect(receiver.receive(hostStopState(), 20)).toMatchObject({
      render: true,
      playingChanged: true,
      songChanged: true,
      activeSongId: null,
    });
  });

  it('renders an unchanged state only after the refresh time since the last render', () => {
    const receiver = createHostStateReceiver();
    receiver.receive(playing, 5000);
    const at = (ms: number) => receiver.receive({ ...playing, currentTime: ms }, 5000 + ms);
    expect(at(TV_RENDER_REFRESH_MS - 1)).toMatchObject({ render: false, ...nothing });
    expect(at(TV_RENDER_REFRESH_MS)).toMatchObject({ render: true, ...nothing });
    expect(at(TV_RENDER_REFRESH_MS + 1).render).toBe(false);
  });

  it('starts over after reset', () => {
    const receiver = createHostStateReceiver();
    receiver.receive(playing, 0);
    receiver.reset();
    expect(receiver.receive(playing, 1)).toMatchObject({
      render: true,
      playingChanged: true,
      songChanged: true,
    });
  });
});
