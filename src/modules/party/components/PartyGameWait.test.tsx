import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { releaseRoomPeers, retainRoomPeer } from '../../room-game';
import { GameWaitNotice, PartyGameWait } from './PartyGameWait';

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

it('a double tap cannot confirm: Cancel takes the place of the first button', () => {
  const slots = (asking: boolean) => {
    const html = renderToStaticMarkup(
      <GameWaitNotice asking={asking} onToggle={() => {}} onConfirm={() => {}} />,
    );
    // The first button sits in the alert's action slot, the confirm button in its message.
    const at = html.lastIndexOf('MuiAlert-action');
    return { message: html.slice(0, at), action: html.slice(at) };
  };
  expect(slots(false).action).toContain('party.gameWait.restart');
  expect(slots(false).message).not.toContain('<button');
  expect(slots(true).action).toContain('common.cancel');
  expect(slots(true).action).not.toContain('party.gameWait.confirm');
  expect(slots(true).message).toMatch(/<button.*party\.gameWait\.confirm</s);
});
