// @vitest-environment happy-dom
/**
 * A server named by a link may answer with anything (#2352): nothing malformed is stored or shown,
 * and what an earlier version stored of it no longer breaks the start page.
 */
import { expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { DrawPotAdmin } from './DrawPotAdmin';
import { DrawPotGame } from './DrawPotGame';
import { loadHistory, loadHosted } from './logic/localStore';
import {
  COMPANION,
  createPot,
  drawButton,
  draws,
  freshWorldPerTest,
  listed,
  openPage,
  openRoute,
  tapDraw,
  world,
} from './testing/participantPage';

vi.mock('react-i18next', () => {
  // one object for all renders: the header takes a new `t` for a change and renders again
  const translation = { t: (key: string) => key, i18n: { language: 'en' } };
  return {
    useTranslation: () => translation,
    initReactI18next: { type: '3rdParty', init: () => {} },
  };
});
freshWorldPerTest();

const openStartPage = () => openRoute('/', '/', <DrawPotGame />);
const openHostPage = (potId: string, server: string) =>
  openRoute('/admin/:potId', `/admin/${potId}?server=${server}#key=k`, <DrawPotAdmin />);

const draw = { at: 5, entryId: '0', label: 'A', participantId: 'p' };
const history = { potId: 'good', title: 'My draws', mode: 'pot', draws: [draw], lastSeen: 5 };
const hosted = {
  id: 'own',
  adminKey: 'k',
  title: 'My pot',
  mode: 'pot',
  createdAt: 1,
  expiresAt: 2,
};
/** `new Date` and `Intl` know no later time; formatting one throws. */
const AFTER_ALL_TIME = 1e300;

const BAD_HISTORY: [string, object][] = [
  ['draws that are no list', { draws: 'x' }],
  ['no draws', { draws: undefined }],
  ['a draw that is no record', { draws: [null] }],
  ['a draw whose label is an object', { draws: [{ ...draw, label: {} }] }],
  ['a draw without a time', { draws: [{ ...draw, at: 'x' }] }],
  ['a title that is an object', { title: {} }],
];
it.each(BAD_HISTORY)('opens the start page with stored draws that have %s', async (_, bad) => {
  storage.setJson(STORAGE_KEYS.DRAWPOT_HOSTED, [hosted]);
  storage.setJson(STORAGE_KEYS.DRAWPOT_HISTORY, [{ ...history, potId: 'bad', ...bad }, history]);
  await openStartPage();
  expect(listed()).toEqual(['My pot', 'My draws']);
});

const BAD_HOSTED: [string, object][] = [
  ['a title that is an object', { title: {} }],
  ['an expiry that is no number', { expiresAt: 'x' }],
  ['an expiry after all time', { expiresAt: AFTER_ALL_TIME }],
  ['a creation that is no number', { createdAt: 'x' }],
];
it.each(BAD_HOSTED)('opens the start page with a stored own pot that has %s', async (_, bad) => {
  storage.setJson(STORAGE_KEYS.DRAWPOT_HOSTED, [{ ...hosted, id: 'bad', ...bad }, hosted]);
  storage.setJson(STORAGE_KEYS.DRAWPOT_HISTORY, [history]);
  await openStartPage();
  expect(listed()).toEqual(['My pot', 'My draws']);
});

/** Replaces fields of the pot in an answer, also of the pot a draw answers with. */
const withPot = (over: object) => (body: unknown) => {
  const answer = body as { pot?: object };
  return answer.pot ? { ...answer, pot: { ...answer.pot, ...over } } : { ...answer, ...over };
};
const BAD_VIEWS: [string, (body: unknown) => unknown][] = [
  ['no JSON object', () => null],
  ['an empty answer', () => ({})],
  ['draws that are no list', withPot({ myDraws: 'x' })],
  ['a draw whose label is an object', withPot({ myDraws: [{ ...draw, label: {} }] })],
  ['a draw after all time', withPot({ myDraws: [{ ...draw, at: AFTER_ALL_TIME }] })],
  ['a title that is an object', withPot({ title: {}, myDraws: [draw] })],
  ['a description that is an object', withPot({ description: {}, myDraws: [draw] })],
  ['entries that are no list', withPot({ entries: 'x', myDraws: [draw] })],
  ['no settings', withPot({ settings: null, myDraws: [draw] })],
];
it.each(BAD_VIEWS)('stores nothing of a pot answered with %s', async (_, tamper) => {
  createPot('potOne', {}, COMPANION);
  world.tamper = tamper;
  await openPage('potOne', COMPANION);
  expect(document.body.textContent).toContain('drawpot.errors.unavailable');
  expect(loadHistory()).toEqual([]);

  await openStartPage();
  expect(document.body.textContent).toContain('drawpot.home.historyEmpty');
});

it.each(BAD_VIEWS)(
  'keeps the stored result when the pot is answered with %s',
  async (_, tamper) => {
    createPot('potOne', {}, COMPANION);
    await openPage('potOne', COMPANION);
    await tapDraw();
    const stored = loadHistory();

    world.tamper = tamper;
    await openPage('potOne', COMPANION);
    expect(listed()).toEqual([draws('potOne', COMPANION)[0].label]);
    expect(loadHistory()).toEqual(stored);
  },
);

it('asks for the same draw again after a malformed answer to it', async () => {
  createPot('potOne', { maxDrawsPerParticipant: null });
  await openPage('potOne');
  world.tamper = () => ({ draw: 'x' });
  await tapDraw();
  expect(document.body.textContent).toContain('drawpot.errors.unavailable');
  expect(loadHistory()).toEqual([]);

  world.tamper = null;
  await tapDraw();
  expect(draws('potOne')).toHaveLength(1);
  expect(loadHistory().map((h) => h.draws)).toEqual([draws('potOne')]);
});

it('ignores malformed draws in a refusal', async () => {
  createPot('potOne');
  await openPage('potOne');
  await tapDraw();
  const stored = loadHistory();
  storage.remove(STORAGE_KEYS.DRAWPOT_HISTORY);
  world.tamper = withPot({ drawsLeft: 1, myDraws: [] });
  await openPage('potOne');
  expect(drawButton()).toBeDefined();

  world.tamper = withPot({ myDraws: 'x' });
  await tapDraw();
  expect(document.body.textContent).toContain('drawpot.errors.limit_reached');
  expect(loadHistory()).toEqual([]);

  world.tamper = null;
  await openPage('potOne');
  expect(loadHistory().map((h) => h.draws)).toEqual(stored.map((h) => h.draws));
});

const BAD_HOST_VIEWS: [string, (body: unknown) => unknown][] = [
  ['an empty answer', () => ({})],
  ['a title that is an object', withPot({ title: {} })],
  ['an expiry that is no number', withPot({ expiresAt: 'x' })],
  ['an expiry after all time', withPot({ expiresAt: AFTER_ALL_TIME })],
  ['a draw log that is no list', withPot({ draws: 'x' })],
  ['a draw log without participants', withPot({ draws: [{ at: 1, label: null }] })],
  ['no entries', withPot({ entries: null })],
];
it.each(BAD_HOST_VIEWS)('stores no own pot answered with %s', async (_, tamper) => {
  createPot('potOne', {}, COMPANION);
  world.tamper = tamper;
  await openHostPage('potOne', COMPANION);
  expect(document.body.textContent).toContain('drawpot.errors.unavailable');
  expect(loadHosted()).toEqual([]);
});

it.each([true, false])(
  'stores a pot opened with a host link (host sees results: %s)',
  async (hostSeesResults) => {
    createPot('potOne', { hostSeesResults }, COMPANION);
    await openPage('potOne', COMPANION);
    await tapDraw();
    await openHostPage('potOne', COMPANION);
    expect(document.body.textContent).toContain('drawpot.admin.status');
    expect(loadHosted().map((p) => [p.id, p.server, p.title])).toEqual([
      ['potOne', COMPANION, 'Pot'],
    ]);
    await openStartPage();
    expect(listed()).toEqual(['Pot', 'Pot']);
  },
);
