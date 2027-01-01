// @vitest-environment happy-dom
/** #2166: Cleo hears about Ben's turn, also when he wrote it without internet and closed the app. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { fakeBroker } from '../../modules/sync/testing/fakeMqttBroker';
import { TestPhones, until } from '../../modules/sync/testing/testPhones';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
vi.mock('react-i18next', () => {
  const translation = { t: (key: string) => key, i18n: { language: 'en' } }; // the same `t` every time
  return { useTranslation: () => translation };
});
vi.mock('../../hooks/useBreakpoint', () => ({ useIsPhone: () => true, useIsDesktop: () => false }));
vi.mock('../../lib/i18n', () => ({ default: { t: (key: string) => key, language: 'en' } }));

const loadApp = async () => ({
  ...(await import('../../context/TitleContext')),
  ...(await import('../../context/LayoutContext')),
  ...(await import('./StorytellerGame')),
  ...(await import('./logic/engine')),
  ...(await import('../../modules/player-management')),
  ...(await import('../../modules/sync/roomKeys')),
});

let phones: TestPhones;
let host: HTMLElement;
let root: Root;

/** Starts the app on Ben's phone and taps the story in the list. */
async function openStory() {
  const { TitleProvider, LayoutProvider, StorytellerGame } = await phones.open('ben', loadApp);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <TitleProvider>
          <LayoutProvider>
            <StorytellerGame />
          </LayoutProvider>
        </TitleProvider>
      </MemoryRouter>,
    ),
  );
  const title = () => [...host.querySelectorAll('li p')].find((p) => p.textContent === 'Our story');
  await until(() => title() !== undefined);
  await act(async () => (title() as HTMLElement).click());
  await until(() => !host.textContent!.includes('storyteller.savedStories'));
}
function closeApp() {
  act(() => root.unmount());
  host.remove();
  phones.close();
}
async function write(text: string) {
  const { set } = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!;
  const field = host.querySelector('textarea')!;
  await act(async () => {
    set!.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const buttons = [...host.querySelectorAll('button')];
  const submit = buttons.find((b) => b.textContent!.includes('storyteller.submitTurn'))!;
  await act(async () => submit.click());
  await until(() => host.textContent!.includes('storyteller.waitingTitle'));
}

afterEach(() => {
  closeApp();
  fakeBroker.live = false;
  vi.unstubAllGlobals();
});

it('once Ben opens the story again', async () => {
  const pushes: string[] = [];
  let online = true;
  vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
    if (!online) throw new TypeError('Failed to fetch');
    if (init?.method === 'POST') pushes.push(JSON.parse(String(init.body)).topic);
    return new Response('{}');
  });
  phones = new TestPhones();
  const { ensureRoomKey, LocalStoryEngine, inviteSeat } = await phones.open('ben', loadApp);
  const { id, players } = await LocalStoryEngine.createGame({
    name: 'Our story',
    players: ['Ben', 'Cleo'],
    language: 'en',
  });
  ensureRoomKey(id, 'local');
  await LocalStoryEngine.updateGameDetails(id, {
    players: (stored) =>
      inviteSeat(stored, players[1].id).map((p, i) => (i ? { ...p, ntfyTopic: 'cleo' } : p)),
  });

  await openStory();
  online = false;
  await act(async () => fakeBroker.setOnline(false));
  await write('Once upon a time');
  closeApp();
  const sent = () => fakeBroker.on(`lgg/storyteller/v1/${id}`).length;
  expect(sent()).toBe(0);

  online = true;
  await openStory();
  await until(() => pushes.length > 0);
  expect(sent()).toBe(1);
  expect(pushes).toEqual(['cleo']);
}, 15_000);
