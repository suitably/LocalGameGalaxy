// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCompanionSong, type CompanionSong } from '../../../lib/companion/songScoresApi';
import { DEMO_SONGS } from '../demoSongs';
import { StageEngine } from './engine/StageEngine';
import { readMusicXmlText } from './loadScore';
import { rememberSong } from './logic/lastSession';
import { saveToNotesLibrary, type NotesSaveResult } from './logic/notesLibrarySync';
import type { CatalogScore } from './logic/scoreCatalog';
import { loadSongScore, type ServerScoreLoad } from './serverScoreLoad';
import { useResumeLastSong } from './useResumeLastSong';
import { useStageSong, type StageSongState } from './useStageSong';

vi.mock('../../../lib/companion/songScoresApi', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isCompanionEnabled: () => true,
  getCompanionSong: vi.fn(),
}));
vi.mock('./serverScoreLoad', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadSongScore: vi.fn(),
}));
vi.mock('./logic/notesLibrarySync', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  saveToNotesLibrary: vi.fn(),
}));
vi.mock('./useExactRecordingUrl', () => ({ useExactRecordingUrl: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const DEMO = { title: DEMO_SONGS[0].title, xml: DEMO_SONGS[0].xmlContent };

/** The server's answers, each given by the test: `answers[title].resolve()`. */
let answers: Record<string, { resolve: () => void; reject: (e: Error) => void }>;
const item = (title: string) =>
  ({
    file: 'score.musicxml',
    score: { file: 'score.musicxml' },
    song: { id: title, title },
  }) as unknown as CatalogScore;
const loadOf = (title: string): ServerScoreLoad => ({
  loaded: readMusicXmlText(DEMO.xml, title),
  origin: { kind: 'notes', title, songId: title, scoreFile: 'score.musicxml' },
  recording: { name: 'mix.mp3', url: '/mix.mp3', local: false },
  marks: {
    marks: [
      { bar: 0, sec: 0 },
      { bar: 1, sec: 2 },
    ],
    offsetSec: 0,
    audio: 'mix.mp3',
  } as unknown as ServerScoreLoad['marks'],
});

let state: StageSongState;
function Stage({ engine }: { engine: StageEngine }) {
  const song = useStageSong(engine, DEMO);
  useResumeLastSong(song);
  useEffect(() => {
    state = song;
  });
  return null;
}
let cleanup = () => {};
async function openNotes() {
  const root = createRoot(document.createElement('div'));
  const engine = new StageEngine();
  await act(async () => root.render(<Stage engine={engine} />));
  cleanup = () => act(() => root.unmount());
}
const settle = (run: () => void) => act(async () => run());
const onStage = () => (state.origin as { title: string }).title;

beforeEach(() => {
  answers = {};
  rememberSong({ kind: 'example', title: DEMO.title });
  vi.mocked(loadSongScore).mockImplementation(
    (song) =>
      new Promise((resolve, reject) => {
        answers[song.title] = { resolve: () => resolve(loadOf(song.title)), reject };
      }),
  );
});
afterEach(() => cleanup());

describe('the last song picked goes on stage (#1301)', () => {
  it('when the first answers first', async () => {
    await openNotes();
    let first: Promise<unknown> = Promise.resolve();
    await settle(() => void (first = state.loadCatalogScore(item('A'))));
    await settle(() => void state.loadCatalogScore(item('B')));
    await settle(() => answers.A.resolve());
    expect(await first).toBe('superseded');
    expect(onStage()).toBe(DEMO.title);
    expect(state.loadingTitle).toBe('B');

    await settle(() => answers.B.resolve());
    expect(onStage()).toBe('B');
    expect(state.loading).toBe(false);
  });

  it('when the first answers last, or fails', async () => {
    await openNotes();
    await settle(() => void state.loadCatalogScore(item('A')));
    await settle(() => void state.loadCatalogScore(item('B')));
    await settle(() => answers.B.resolve());
    await settle(() => answers.A.reject(new Error('gone')));
    expect(onStage()).toBe('B');
    expect(state.error).toBeNull();
  });

  it('while the song of the last visit is still looked up', async () => {
    rememberSong({ kind: 'notes', title: 'Old', songId: 'Old', scoreFile: 'score.musicxml' });
    let found: (song: CompanionSong) => void = () => {};
    vi.mocked(getCompanionSong).mockReturnValue(new Promise((r) => (found = r)));
    await openNotes();
    await settle(() => void state.loadCatalogScore(item('B')));
    await settle(() =>
      found({ id: 'Old', title: 'Old', scores: [{ file: 'score.musicxml' }] } as never),
    );
    expect(answers.Old).toBeUndefined();
    await settle(() => answers.B.resolve());
    expect(onStage()).toBe('B');
  });

  it('while the song of the last visit is loading', async () => {
    rememberSong({ kind: 'notes', title: 'Old', songId: 'Old', scoreFile: 'score.musicxml' });
    vi.mocked(getCompanionSong).mockResolvedValue({
      id: 'Old',
      title: 'Old',
      scores: [{ file: 'score.musicxml' }],
    } as never);
    await openNotes();
    await settle(() => void state.loadCatalogScore(item('B')));
    await settle(() => answers.Old.resolve());
    await settle(() => answers.B.resolve());
    expect(onStage()).toBe('B');
  });

  it('but a recording added meanwhile stays with its song', async () => {
    await openNotes();
    await settle(() => void state.loadCatalogScore(item('A')));
    await settle(() => state.setRecordingFile(new File([], 'own.mp3')));
    expect(state.loading).toBe(false);
    await settle(() => answers.A.resolve());
    expect(onStage()).toBe(DEMO.title);
    expect(state.recording?.name).toBe('own.mp3');
  });
});

describe('a correction made while saving (#1301)', () => {
  let stored: (result: NotesSaveResult) => void;
  beforeEach(async () => {
    vi.mocked(saveToNotesLibrary).mockReturnValue(new Promise((r) => (stored = r)));
    await openNotes();
    await settle(() => void state.loadCatalogScore(item('A')));
    await settle(() => answers.A.resolve());
    await settle(() => state.setOffsetSec(0.1));
    await settle(() => void state.saveToServer());
  });
  const finish = () =>
    settle(() => stored({ songId: 'A', scoreFile: 'score.musicxml', recordingName: 'mix.mp3' }));

  it('still has to be saved', async () => {
    expect(state.saving).toBe(true);
    await settle(() => state.setOffsetSec(0.35));
    await finish();
    expect(state.offset).toBe(0.35);
    expect(state.saved).toBe(false);
    expect(state.saving).toBe(false);
  });

  it('without one the song counts as saved', async () => {
    await finish();
    expect(state.saved).toBe(true);
  });
});
