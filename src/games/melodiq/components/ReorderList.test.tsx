// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import de from '../../../../public/locales/de/translation.json';
import en from '../../../../public/locales/en/translation.json';
import type { QueueItem } from '../hooks/queueContext';
import type { SongParticipantsApi } from '../hooks/useSongParticipants';
import { CURRENT_SONG } from '../logic/songParticipants';
import { HostQueueDrawer } from './HostQueueDrawer';
import { QueueParticipantDialog } from './QueueParticipantDialog';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const queue = ['Alpha', 'Beta'].map(
  (title) => ({ id: `id-${title}`, song: { title, artist: 'Band' }, addedAt: 0 }) as QueueItem,
);
vi.mock('../hooks/queueContext', () => ({ useQueue: () => ({ queue, nowPlaying: null }) }));
vi.mock('../phoneClientContext', () => ({
  useClientEngine: () => ({ clientRole: 'guest', clientProfile: { deviceId: '' } }),
}));
vi.mock('../../../hooks/useBreakpoint', () => ({ useIsPhone: () => true }));
vi.mock('./HistoryDrawer', () => ({ HistoryDrawer: () => null }));

const singers = {
  participantsOf: () => [
    { profileId: 'p1', name: 'Ann' },
    { profileId: 'p2', name: 'Bo' },
  ],
  selectableProfiles: [
    { id: 'p3', name: 'Cy' },
    { id: 'p4', name: '' },
  ],
} as unknown as SongParticipantsApi;

let cleanUp = () => {};
afterEach(() => cleanUp());

async function show(ui: React.ReactNode) {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({
    lng: 'de',
    resources: { de: { translation: de }, en: { translation: en } },
    interpolation: { escapeValue: false }, // as in lib/i18n.ts
  });
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  cleanUp = () => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  };
  await act(async () =>
    root.render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>{ui}</MemoryRouter>
      </I18nextProvider>,
    ),
  );
  return i18n;
}

const handles = () => [
  ...document.querySelectorAll<HTMLElement>('[data-rfd-drag-handle-draggable-id]'),
];
const names = () => handles().map((handle) => handle.getAttribute('aria-label'));
const instructions = () =>
  document.getElementById(handles()[0].getAttribute('aria-describedby')!)?.textContent;
const announced = () => document.querySelector('[aria-live="assertive"]')?.textContent;
const press = (code: string, keyCode: number) =>
  act(async () => {
    handles()[0].dispatchEvent(
      new KeyboardEvent('keydown', { code, keyCode, bubbles: true, cancelable: true } as never),
    );
  });

const lists: [string, React.ReactNode, string, string][] = [
  [
    'queue',
    <HostQueueDrawer open onClose={() => {}} songParticipants={singers} />,
    'Alpha',
    'Beta',
  ],
  [
    'singers',
    <QueueParticipantDialog
      open
      onClose={() => {}}
      target={CURRENT_SONG}
      songParticipants={singers}
    />,
    'Ann',
    'Bo',
  ],
];

it.each(lists)('names the handles of the %s and explains them (#2213)', async (_, ui, a, b) => {
  const i18n = await show(ui);
  expect(names()).toEqual([`${a} verschieben`, `${b} verschieben`]);
  expect(instructions()).toBe(de.melodiq.reorder.instructions);

  await act(async () => void (await i18n.changeLanguage('en')));
  expect(names()).toEqual([`Move ${a}`, `Move ${b}`]);
  expect(instructions()).toBe(en.melodiq.reorder.instructions);
});

it.each(lists)('announces a move in the %s in the app language (#2213)', async (_, ui, a) => {
  await show(ui);
  await press('Space', 32);
  expect(announced()).toBe(`${a} aufgenommen. Position 1 von 2.`);
  await press('Escape', 27);
  expect(announced()).toBe(`Abgebrochen. ${a} ist wieder auf Position 1 von 2.`);
});

it('names each singer switch after its singer (#2323)', async () => {
  await show(
    <QueueParticipantDialog
      open
      onClose={() => {}}
      target={CURRENT_SONG}
      songParticipants={singers}
    />,
  );
  const switches = [...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  expect(switches.map((input) => [input.getAttribute('aria-label'), input.checked])).toEqual([
    ['Ann', true],
    ['Bo', true],
    [de.melodiq.participant_bot, false],
    ['Cy', false],
    [de.melodiq.participant_unknown, false],
  ]);
});
