// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { SongMeta } from '../db';
import type { UserProfile } from '../types';
import { useHistory } from './useHistory';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const toArray = vi.hoisted(() => vi.fn(async () => []));
vi.mock('../db', () => ({ default: { scores: { toArray } } }));

const songs: SongMeta[] = [];
const profiles: UserProfile[] = [];
function Probe({ open }: { open: boolean }) {
  useHistory(songs, profiles, open);
  return null;
}

it('reads the scores only while the history is open (#1454)', async () => {
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Probe open={false} />));
  expect(toArray).not.toHaveBeenCalled();
  await act(async () => root.render(<Probe open />));
  expect(toArray).toHaveBeenCalledOnce();
  act(() => root.unmount());
});
