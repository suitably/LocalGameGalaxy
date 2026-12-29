// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { QueueItem } from '../hooks/queueContext';
import type { SongParticipantsApi } from '../hooks/useSongParticipants';
import { QueueDrawerItem } from './QueueDrawerItem';
import { ReorderList } from './ReorderList';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const screen = vi.hoisted(() => ({ phone: true }));
vi.mock('../../../hooks/useBreakpoint', () => ({ useIsPhone: () => screen.phone }));
vi.mock('./SingerActions', () => ({ SingerActions: () => null }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const item = { id: 'q1', song: { title: 'Alpha', artist: 'Band' }, addedAt: 0 } as QueueItem;
const songParticipants = {
  participantsOf: () => ['Xaver', 'Yara', 'Zoe'].map((name) => ({ profileId: name, name })),
} as unknown as SongParticipantsApi;

let cleanUp = () => {};
afterEach(() => cleanUp());

function show() {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  cleanUp = () => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  };
  act(() =>
    root.render(
      <ReorderList droppableId="q" items={[{ id: 'q1', name: 'Alpha' }]} onMove={() => {}}>
        <QueueDrawerItem
          item={item}
          index={0}
          draggable
          songParticipants={songParticipants}
          onManageSingers={() => {}}
          canRemove
          onRemove={() => {}}
        />
      </ReorderList>,
    ),
  );
  const row = document.querySelector('li')!;
  /** The part of the row, a direct child, that holds the title. */
  const titlePart = [...row.children].find((part) => part.textContent?.includes('Alpha'))!;
  return { row, titlePart };
}

// happy-dom has no layout: these check what shares the row's width with the title, not pixels
it('puts the singers below the title on a phone and drops the music icon (#2322)', () => {
  screen.phone = true;
  const { row, titlePart } = show();
  expect(titlePart.textContent).toBe('AlphaBandXYZ');
  expect(row.querySelector('[data-testid="MusicNoteRoundedIcon"]')).toBeNull();
});

it('keeps singers and music icon beside the title on a wider screen', () => {
  screen.phone = false;
  const { row, titlePart } = show();
  expect(titlePart.textContent).toBe('AlphaBand');
  expect(row.textContent).toContain('XYZ');
  expect(row.querySelector('[data-testid="MusicNoteRoundedIcon"]')).not.toBeNull();
});
