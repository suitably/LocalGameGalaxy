// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { VirtuosoMockContext } from 'react-virtuoso';
import { afterEach, describe, expect, it } from 'vitest';
import { LibraryGroupList, type LibraryGroup } from './LibraryGroupList';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const GROUPS: LibraryGroup[] = Array.from({ length: 1200 }, (_, i) => ({
  key: `artist:${i}`,
  title: `Artist ${i}`,
  subtitle: '1 song',
  sections: [
    { key: `album:${i}`, label: 'Album', songs: [{ id: `s${i}`, title: `Song ${i}`, artist: '' }] },
  ],
}));
/** The test page has no layout, so the sizes come from here: ten rows fill the screen. */
const LAYOUT = { viewportHeight: 600, itemHeight: 60 };

let container: HTMLElement;
let cleanup = () => {};
afterEach(() => cleanup());

const open = async (groups: LibraryGroup[]) => {
  container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
  await act(async () =>
    root.render(
      <VirtuosoMockContext.Provider value={LAYOUT}>
        <div style={{ overflowY: 'auto' }}>
          <LibraryGroupList groups={groups} renderSong={(song) => <li>{song.title}</li>} />
        </div>
      </VirtuosoMockContext.Provider>,
    ),
  );
};
const rows = () => [...container.querySelectorAll<HTMLElement>('[aria-expanded]')];
const expanded = () => rows().map((row) => row.getAttribute('aria-expanded') === 'true');
const tap = (index: number) => act(async () => rows()[index].click());

describe('LibraryGroupList', () => {
  it('draws a screenful of 1,200 groups, not all of them (#2595)', async () => {
    await open(GROUPS);
    expect(rows().length).toBeGreaterThanOrEqual(10);
    expect(rows().length).toBeLessThan(40);
    expect(rows()[0].textContent).toContain('Artist 0');
  });

  it('opens one group at a time', async () => {
    await open(GROUPS.slice(0, 3));
    expect(expanded()).toEqual([false, false, false]);
    await tap(0);
    expect(expanded()).toEqual([true, false, false]);
    expect(container.textContent).toContain('Song 0');
    await tap(2);
    expect(expanded()).toEqual([false, false, true]);
    expect(container.textContent).toContain('Song 2');
    await tap(2);
    expect(expanded()).toEqual([false, false, false]);
  });
});
