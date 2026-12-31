// @vitest-environment happy-dom
/**
 * A turn that can no longer be sent says why in the app's language (#2458). "Elsewhere" is a second
 * writer on this device's storage, as another tab; Excalidraw itself is a stand-in.
 */
import 'fake-indexeddb/auto';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NotifyContext } from '../../../hooks/notifyContextCore';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { typeInto } from '../../../lib/testing/typeInto';
import { until } from '../../../modules/sync/testing/testPhones';
import { EditGameDialog } from '../components/EditGameDialog';
import { GuessArtRoundBody } from '../components/GuessArtRoundBody';
import { LocalGameEngine } from '../logic/engine';
import { useGuessArtGame } from './useGuessArtGame';

vi.mock('react-i18next', async (original) => {
  const { localeT } = await import('../../../lib/testing/localeT');
  const german = { t: localeT('de'), i18n: { language: 'de' } };
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => german,
  };
});
vi.mock('mqtt', async () => {
  const { fakeMqttModule } = await import('../../../modules/sync/testing/fakeMqttBroker');
  return fakeMqttModule;
});
vi.mock('../../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'de' } }));
vi.mock('../components/ExcalidrawViewer', () => ({ ExcalidrawViewer: () => null }));
vi.mock('../../../modules/drawing/ExcalidrawLazy', () => ({
  ExcalidrawLazy: ({ onChange }: { onChange: (...scene: unknown[]) => void }) => (
    <button onClick={() => onChange([{ id: 'e1', type: 'freedraw' }], {}, {})}>stroke</button>
  ),
}));

const SCENE = JSON.stringify({ elements: [{ id: 'e1' }], appState: {}, files: {} });
const GONE = 'Dieses Spiel gibt es auf diesem Gerät nicht mehr.';
const OVER = 'Dieser Zug ist schon gespielt. Das Spiel ist weiter.';
const FAILED = 'Das ließ sich nicht speichern. Versuch es noch einmal.';

const show = mountForTests();
const notify = vi.fn();
let gameId: string;

function Game() {
  const { game, round, loading, ...actions } = useGuessArtGame(gameId, 'de');
  if (!game) return null;
  return (
    <>
      <GuessArtRoundBody
        game={game}
        round={round}
        gameLoading={loading}
        isHost
        isCurrentDrawerLocal
        isCurrentGuesserLocal
        onSelectWord={actions.selectWord}
        onSubmitDrawing={actions.submitDrawing}
        onSubmitGuess={actions.submitGuess}
        onRequestHint={actions.requestHint}
      />
      <output>{round?.status}</output>
    </>
  );
}

const status = () => document.querySelector('output')?.textContent;
const alertText = () => document.querySelector('[role="alert"]')?.textContent;
const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (b) => b.textContent === name || b.getAttribute('aria-label') === name,
  );
async function tap(name: string) {
  await until(() => Boolean(button(name)));
  await act(async () => button(name)!.click());
}
async function open(phase: string) {
  await show(
    <NotifyContext.Provider value={notify}>
      <Game />
    </NotifyContext.Provider>,
  );
  await until(() => status() === phase);
}
async function enterWord() {
  await tap('Eigenes Wort');
  await typeInto(document.querySelector('input')!, 'Hund');
  await tap('Zeichnen starten');
}
async function draw() {
  await tap('stroke');
  await tap('Fertig gezeichnet');
}
async function guess(word: string) {
  await typeInto(document.querySelector('input')!, word);
  await tap('Tipp abgeben');
}
const wordElsewhere = () =>
  LocalGameEngine.selectWord(gameId, { word: 'Katze', languageCode: 'de' });
const drawingElsewhere = () => LocalGameEngine.submitDrawing(gameId, SCENE);

beforeEach(async () => {
  notify.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const game = await LocalGameEngine.createGame({ players: ['Anna', 'Ben'], language: 'de' });
  gameId = game.id;
});
afterEach(() => vi.restoreAllMocks());

it('a word for a game deleted in another tab', async () => {
  await open('selecting');
  await LocalGameEngine.deleteGame(gameId);
  await enterWord();
  await until(() => Boolean(alertText()));
  expect(alertText()).toBe(GONE);
  expect(notify).not.toHaveBeenCalled();
});

it('a word that was already chosen elsewhere opens the drawing', async () => {
  await open('selecting');
  await wordElsewhere();
  await enterWord();
  await until(() => status() === 'drawing');
  expect(notify).toHaveBeenCalledExactlyOnceWith(OVER, 'info');
  expect(alertText()).toBeUndefined();
});

it('a drawing that was already sent elsewhere opens the guess', async () => {
  await wordElsewhere();
  await open('drawing');
  await drawingElsewhere();
  await draw();
  await until(() => status() === 'guessing');
  expect(notify).toHaveBeenCalledExactlyOnceWith(OVER, 'info');
});

it.each([
  ['a guess', () => guess('Hund')],
  ['a hint', () => tap('Tipp anfordern')],
])('%s after the word was guessed elsewhere opens the next round', async (_, move) => {
  await wordElsewhere();
  await drawingElsewhere();
  await open('guessing');
  await LocalGameEngine.submitGuess(gameId, 'Katze');
  await move();
  await until(() => status() === 'selecting');
  expect(notify).toHaveBeenCalledExactlyOnceWith(OVER, 'info');
});

it.each([
  ['a word', 'selectWord', 'selecting', enterWord],
  ['a drawing', 'submitDrawing', 'drawing', draw],
  ['a guess', 'submitGuess', 'guessing', () => guess('Hund')],
  ['a hint', 'requestHint', 'guessing', () => tap('Tipp anfordern')],
] as const)('%s that the full storage refuses can be sent again', async (_, move, phase, play) => {
  if (phase !== 'selecting') await wordElsewhere();
  if (phase === 'guessing') await drawingElsewhere();
  await open(phase);
  vi.spyOn(LocalGameEngine, move).mockRejectedValueOnce(new Error('QuotaExceededError'));
  await play();
  await until(() => Boolean(alertText()));
  expect(alertText()).toBe(FAILED);
  expect(status()).toBe(phase);
  expect(notify).not.toHaveBeenCalled();
});

it('new names for a game deleted in another tab', async () => {
  const { game } = await LocalGameEngine.getGameSnapshot(gameId);
  await LocalGameEngine.deleteGame(gameId);
  await show(
    <EditGameDialog
      open
      onClose={() => {}}
      game={game}
      onSave={async ({ name }) => void (await LocalGameEngine.updateGameDetails(gameId, { name }))}
    />,
  );
  await tap('Änderungen speichern');
  await until(() => Boolean(alertText()));
  expect(alertText()).toBe(GONE);
});
