import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import type { ConfirmDialogProps } from '../../../components/common/ConfirmDialog';
import { releaseRoomPeers, retainRoomPeer } from '../../room-game';
import { PartyGameWait } from './PartyGameWait';

const shownDialog = vi.hoisted(() => vi.fn<(props: ConfirmDialogProps) => null>(() => null));
vi.mock('../../../components/common/ConfirmDialog', () => ({ ConfirmDialog: shownDialog }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(() => releaseRoomPeers('R'));

it.each([
  { state: 'waits a while already', since: 6000, shown: true },
  { state: 'has just begun to wait', since: 1000, shown: false },
  { state: 'runs the game', since: null, shown: false },
])('offers a new start to a new host only when it $state', ({ since, shown }) => {
  const waitingSince = since === null ? null : Date.now() - since;
  const startAgain = vi.fn();
  retainRoomPeer('game', 'R', () => ({ stop: () => {}, waitingSince, startAgain }));
  const html = renderToStaticMarkup(<PartyGameWait roomId="R" />);
  expect(html.includes('party.gameWait.restart')).toBe(shown);
  expect(startAgain).not.toHaveBeenCalled();
});

it('starts again only after the dialog was confirmed', () => {
  const startAgain = vi.fn();
  const waitingSince = Date.now() - 6000;
  retainRoomPeer('game', 'R', () => ({ stop: () => {}, waitingSince, startAgain }));
  renderToStaticMarkup(<PartyGameWait roomId="R" />);
  const dialog = shownDialog.mock.lastCall![0];
  expect(dialog).toMatchObject({ open: false, message: 'party.gameWait.confirmMessage' });
  expect(startAgain).not.toHaveBeenCalled();
  dialog.onConfirm();
  expect(startAgain).toHaveBeenCalledOnce();
});
