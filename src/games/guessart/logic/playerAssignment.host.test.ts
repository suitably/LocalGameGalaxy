/** Which device is the host of a game over days, also after the first player was given away (#2463). */
import { expect, it } from 'vitest';
import { getDeviceId } from '../../../lib/deviceIdentity';
import { playerAssignment } from './playerAssignment';
import type { PlayerIdentity } from './types';

const updatedAt = '2026-12-01T10:00:00.000Z';
const seat = (deviceId: string | null, isRemote: boolean) => ({
  isRemote,
  seat: { deviceId, updatedAt },
});
const here = seat(getDeviceId(), false);
const joinedHere = seat(getDeviceId(), true);
const creatorElsewhere = seat('dev_other', false);
const joinedElsewhere = seat('dev_other', true);
const open = seat(null, true);

it.each<[string, Partial<PlayerIdentity>[], boolean]>([
  ['the first player is played here', [here, joinedElsewhere], true],
  ['the first player joined here with a link', [joinedHere, creatorElsewhere], true],
  ['the first player is played elsewhere', [creatorElsewhere, joinedHere], false],
  ['the first player joined elsewhere', [joinedElsewhere, here], false],
  ['given away, another player is still here', [open, here, joinedElsewhere], true],
  ['given away, the others joined elsewhere', [open, joinedElsewhere], true],
  ['given away, nobody joined yet', [open, open], true],
  ['given away, a player joined here', [open, joinedHere], false],
  ['given away, no player here, the creator plays another one', [open, creatorElsewhere], false],
])('%s', (_, seats, isHost) => {
  const players = seats.map((s, i) => ({ id: `p${i}`, name: `P${i}`, ...s }));
  expect(playerAssignment.isHost({ id: 'g', players })).toBe(isHost);
});
