// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { placeVeto } from './chips';
import {
  decksOf,
  dropSavedTimeline,
  isSavedTimeline,
  keepSavedTimeline,
  loadSavedTimeline,
  type SavedTimeline,
} from './savedTimeline';
import { placeLate, placeSong, showSolution, startTimelineGame } from './timeline';
import {
  DEFAULT_OPTIONS,
  isTimelineOptions,
  keepTimelineOptions,
  loadTimelineOptions,
} from './timelineOptions';
import type { Deck, PlacingTurn, TimelineRules, TimelineTurn, VetoingTurn } from './types';

const deck: Deck = {
  id: 'd',
  cards: Object.fromEntries(
    Array.from({ length: 20 }, (_, i) => [
      String(i),
      { title: `T${i}`, artist: 'A', year: String(1950 + i), youtubeId: `id${i}` },
    ]),
  ),
};
const SIDES = [
  { id: '0', name: 'Team 1', members: ['Ann', 'Cleo'] },
  { id: '1', name: 'Team 2', members: ['Ben'], decadeIsEnough: true },
];
const begin = (rules: TimelineRules): PlacingTurn =>
  startTimelineGame(deck, SIDES, rules, () => 0)!;
const plain = begin({ mode: 'versus', target: 5, startChips: null });
const chips = begin({ mode: 'versus', target: 5, startChips: 2 });
const together = begin({ mode: 'together' });
const vetoing = placeVeto(placeSong(chips, 0) as VetoingTurn, '1', 1);

const save = (turn: unknown): SavedTimeline => ({
  turn: turn as TimelineTurn,
  deckIds: ['d'],
  names: ['Ann', 'Ben', 'Cleo'],
  options: DEFAULT_OPTIONS,
});

beforeEach(() => localStorage.clear());

describe('saved game with timelines', () => {
  it('comes back the same from every phase, until it is dropped', () => {
    const turns: TimelineTurn[] = [
      plain,
      chips,
      together,
      vetoing,
      showSolution(vetoing),
      showSolution(plain),
      placeSong(together, 1),
      placeLate(plain),
    ];
    for (const turn of turns) {
      keepSavedTimeline(save(turn));
      expect(loadSavedTimeline()).toEqual(save(turn));
    }
    dropSavedTimeline();
    expect(loadSavedTimeline()).toBeNull();
  });

  it('is refused when something the game reads is missing', () => {
    const song = { ...plain.song, title: undefined };
    const undated = { ...plain.song, year: undefined };
    const broken: unknown[] = [
      null,
      { ...plain, phase: 'finished' },
      { ...plain, mode: 'teams' },
      { ...plain, song },
      { ...plain, round: '1' },
      { ...plain, played: [1] },
      { ...plain, target: null },
      { ...plain, chips: { held: { a: 'x' }, discarded: [] } },
      { ...plain, players: [] },
      { ...plain, players: SIDES },
      { ...plain, playerId: '7' },
      { ...chips, chips: { held: {}, discarded: [undated] } },
      { ...together, lives: undefined },
      { ...together, songs: [undated] },
      { ...together, players: [{ id: '0', name: 'Ann', members: [1] }] },
      { ...vetoing, gap: null },
      { ...vetoing, chips: null },
      { ...vetoing, vetoes: [{ gap: 1 }] },
      { ...showSolution(vetoing), gap: 'early' },
      { ...showSolution(vetoing), taken: undefined },
    ];
    for (const turn of broken)
      expect(isSavedTimeline(save(turn)), JSON.stringify(turn)).toBe(false);
    expect(isSavedTimeline({ ...save(plain), deckIds: [] })).toBe(false);
    expect(isSavedTimeline({ ...save(plain), names: [] })).toBe(false);
    expect(isSavedTimeline({ ...save(plain), options: {} })).toBe(false);
    storage.set(STORAGE_KEYS.TUNETRACE_TIMELINE_GAME, '{"turn":');
    expect(loadSavedTimeline()).toBeNull();
  });

  it('needs all of its playlists', () => {
    const other: Deck = { id: 'e', cards: {} };
    const game = { ...save(plain), deckIds: ['e', 'd'] };
    expect(decksOf(game, [deck, other, { id: 'f', cards: {} }])).toEqual([deck, other]);
    expect(decksOf(game, [deck])).toBeNull();
  });
});

describe('options of the last game', () => {
  it('are kept, and the usual ones come back for what cannot be read', () => {
    expect(loadTimelineOptions()).toEqual(DEFAULT_OPTIONS);
    const options = {
      mode: 'together',
      target: 15,
      startChips: 0,
      pace: { clipSeconds: 15, turnSeconds: 60 },
      teamCount: 2,
      picks: { Ann: 1 },
      decade: ['Ben'],
    } as const;
    keepTimelineOptions(options);
    expect(loadTimelineOptions()).toEqual(options);
    for (const wrong of [
      { mode: 'solo' },
      { target: 11 },
      { startChips: 9 },
      { pace: null },
      { pace: { clipSeconds: 7, turnSeconds: 0 } },
      { pace: { clipSeconds: 0, turnSeconds: 7 } },
      { teamCount: 1 },
      { picks: { Ann: '1' } },
      { decade: [1] },
    ])
      expect(isTimelineOptions({ ...options, ...wrong }), JSON.stringify(wrong)).toBe(false);
    storage.setJson(STORAGE_KEYS.TUNETRACE_TIMELINE_OPTIONS, { ...options, target: 11 });
    expect(loadTimelineOptions()).toEqual(DEFAULT_OPTIONS);
  });
});
