// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  closeGame,
  openGame,
  SONGS,
  button,
  camera,
  event,
  link,
  press,
  server,
  shows,
  text,
  type,
  youtube,
} from './testing/gameHarness';
// After the harness, which brings the IndexedDB it opens.
import { loadOwnChanges, saveCorrection } from './logic/library';
import { OutdatedPullRequestError } from '../../lib/githubForkPr';

const send = vi.hoisted(() => vi.fn());
vi.mock('./logic/correctionPr', () => ({ sendCorrection: send }));

beforeEach(openGame);
afterEach(closeGame);

it('corrects a blocked song with a pasted link and offers to report it', async () => {
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('deck1/1'));
  await event('onError', 150);
  await press('games.tunetrace.play.correct');
  // Without app or server there is YouTube's own page and the link.
  expect(button('games.tunetrace.correct.search')).toBeUndefined();
  expect(link('games.tunetrace.correct.open_youtube').href).toContain('Someone+Card+song');
  expect(button('games.tunetrace.correct.save')).toHaveProperty('disabled', true);

  await type('games.tunetrace.correct.link', 'https://example.com');
  expect(text()).toContain('games.tunetrace.correct.link_wrong');
  await type('games.tunetrace.correct.link', 'https://youtu.be/fffffffffff');
  expect(youtube.videos.at(-1)).toBe('fffffffffff');
  await type('games.tunetrace.correct.year', '19');
  expect(button('games.tunetrace.correct.save')).toHaveProperty('disabled', true);
  await type('games.tunetrace.correct.year', '1985');
  await press('games.tunetrace.correct.save');
  await shows('games.tunetrace.correct.saved');
  const report = new URL(link('games.tunetrace.report.issue').href).searchParams.get('body');
  expect(report).toContain('| Year | 1984 | 1985 |');
  expect(report).toContain('My deck (`deck1`), card 1');

  await press('games.tunetrace.correct.done');
  expect(youtube.videos).toHaveLength(3);
  expect(youtube.videos.at(-1)).toBe('fffffffffff');
  await vi.waitFor(() => expect(document.querySelector('[role=dialog]')).toBeNull());
  await press('games.tunetrace.correct.title');
  await press('games.tunetrace.correct.reset');
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(text()).toContain('1984');
  });
});

it('picks another video from a search on the server', async () => {
  server.enabled = true;
  server.search.mockRejectedValueOnce(new Error('offline'));
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('deck1/1'));
  await press('games.tunetrace.play.reveal');
  await press('games.tunetrace.correct.title');
  await press('games.tunetrace.correct.search');
  expect(text()).toContain('games.tunetrace.correct.search_failed');
  server.search.mockResolvedValue([
    { id: 'ggggggggggg', title: 'Found', uploader: 'U', duration_string: '3:00', thumbnail: '' },
  ]);
  await press('games.tunetrace.correct.search');
  await press('Found');
  expect(youtube.videos.at(-1)).toBe('ggggggggggg');
  await press('games.tunetrace.correct.save');
  await shows('games.tunetrace.correct.saved');
});

it('takes a key on the spot and submits the correction as a pull request', async () => {
  send.mockRejectedValueOnce(new Error('Bad credentials'));
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('deck1/1'));
  await press('games.tunetrace.play.reveal');
  await press('games.tunetrace.correct.title');
  await type('games.tunetrace.correct.year', '1985');
  await press('games.tunetrace.correct.save');
  await shows('games.tunetrace.report.key_hint');
  expect(button('games.tunetrace.report.send')).toBeUndefined();

  await press('github.set_up');
  await type('github.token_label', 'key');
  await act(async () => (document.activeElement as HTMLElement).blur());
  await press('games.tunetrace.report.send');
  await shows('games.tunetrace.report.failed github.error.failed (Bad credentials)');
  send.mockRejectedValueOnce(new OutdatedPullRequestError('Merge conflict'));
  await press('games.tunetrace.report.send');
  await shows('games.tunetrace.report.failed games.tunetrace.report.outdated Merge conflict');
  expect(link('games.tunetrace.report.issue').href).toContain('/issues/new');
  send.mockResolvedValue('https://github.com/o/r/pull/7');
  await press('games.tunetrace.report.send');
  await shows('games.tunetrace.report.sent');
  expect(send).toHaveBeenLastCalledWith(
    expect.objectContaining({ year: '1985', original: SONGS[0] }),
    expect.anything(),
    'key',
  );
  expect(link('games.tunetrace.report.view').href).toBe('https://github.com/o/r/pull/7');
  // The deck editor does not offer it again.
  const { corrections } = await loadOwnChanges('deck1');
  expect(corrections).toMatchObject([{ sent: 'https://github.com/o/r/pull/7' }]);
});

it('plays the corrected song when its card loads another deck with it', async () => {
  const listed = { title: 'New song', artist: 'X', year: '1999', youtubeId: 'bbbbbbbbbbb' };
  await saveCorrection(listed, { ...listed, youtubeId: 'hhhhhhhhhhh' });
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('https://www.hitstergame.com/en/bbbb0001/00001'));
  await press('games.tunetrace.scan.missing_load');
  await shows('games.tunetrace.play.question');
  expect(youtube.videos).toEqual(['hhhhhhhhhhh']);
  await saveCorrection(listed, null);
});

it('reports nothing when a song is set back to what the list says', async () => {
  await saveCorrection(SONGS[0], { ...SONGS[0], year: '1985' });
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('deck1/1'));
  await press('games.tunetrace.play.reveal');
  await press('games.tunetrace.correct.title');
  await type('games.tunetrace.correct.year', '1984');
  await press('games.tunetrace.correct.save');
  await vi.waitFor(() => expect(document.querySelector('[role=dialog]')).toBeNull());
  expect(text()).not.toContain('games.tunetrace.correct.saved');
});
