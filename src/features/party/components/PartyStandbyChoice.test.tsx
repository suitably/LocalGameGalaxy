import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  universalPartyManager,
  type PartyPlayer,
  type PartyRoomState,
} from '../../../modules/party';
import { PartyStandbyChoice } from './PartyStandbyChoice';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const ben: PartyPlayer = {
  id: 'ben',
  name: 'Ben',
  avatarColor: '',
  isHost: false,
  score: 0,
  joinedAt: 1,
  hostJoin: '192.168.1.20:47800:AbC-_0123456789',
};
const render = (
  status: ReturnType<typeof universalPartyManager.standbyStatus>,
  chosen: boolean,
) => {
  vi.spyOn(universalPartyManager, 'standbyStatus').mockReturnValue(status);
  const room: PartyRoomState = {
    roomId: 'R',
    hostId: 'a',
    hostEpoch: 1,
    status: 'lobby',
    activeGame: null,
    players: [ben],
    standby: { id: chosen ? 'ben' : null, epoch: 1, at: 1 },
    updatedAt: 1,
  };
  return renderToStaticMarkup(<PartyStandbyChoice room={room} candidates={[ben]} />);
};

afterEach(() => vi.restoreAllMocks());

describe('PartyStandbyChoice', () => {
  it('shows a working backup without a warning', () => {
    const html = render('ready', true);
    expect(html).toContain('checked');
    expect(html).not.toMatch(/notWorking|noKey|disputed/);
  });

  it.each(['noKey', 'disputed', 'hostNoKey', 'hostDisputed'] as const)(
    'says that a chosen backup does not work: %s',
    (status) => {
      const html = render(status, true);
      expect(html).toContain('party.standby.notWorking');
      expect(html).toContain(`party.standby.${status}`);
      // It can still be switched off.
      expect(html).not.toContain('disabled=""');
    },
  );

  it('a device that cannot be the backup cannot be chosen, and the reason is shown', () => {
    const html = render('noKey', false);
    expect(html).toContain('disabled=""');
    expect(html).toContain('party.standby.noKey');
    expect(html).not.toContain('party.standby.notWorking');
  });
});
