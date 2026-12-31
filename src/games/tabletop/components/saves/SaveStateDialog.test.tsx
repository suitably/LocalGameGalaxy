/** The question before a table save is deleted says which one (#2203). */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { openQuestion, pressNamed, realTexts } from '../../../../lib/testing/deleteQuestion';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import type { TableSaves } from '../../hooks/useTableSaves';
import { SaveStateDialog } from './SaveStateDialog';

const show = mountForTests();
const saves = (remove: TableSaves['remove']) =>
  ({
    serverAvailable: false,
    localSaves: [
      { id: 's1', gameId: 'g', name: 'Friday', savedAt: 1 },
      { id: 's2', gameId: 'g', name: 'Holiday', savedAt: 2 },
    ],
    serverSaves: [],
    permissions: { saveStates: false, saveTemplates: false },
    busy: false,
    loadingId: null,
    remove,
  }) as unknown as TableSaves;

it.each([
  ['en', 'Delete save?', '"Holiday" will be deleted permanently.', ['Cancel', 'Delete']],
  ['de', 'Spielstand löschen?', '„Holiday“ wird endgültig gelöscht.', ['Abbrechen', 'Löschen']],
] as const)('names the save (%s)', async (lng, title, text, buttons) => {
  await realTexts(lng);
  const remove = vi.fn(async () => true);
  await show(<SaveStateDialog open onClose={vi.fn()} gameName="Chess" saves={saves(remove)} />);
  await pressNamed(buttons[1], 1);
  expect(openQuestion()).toEqual({ title, text, buttons });
  expect(document.activeElement?.textContent).toBe(buttons[0]);
  await pressNamed(buttons[1], 2);
  expect(remove).toHaveBeenCalledExactlyOnceWith('local', 's2');
});
