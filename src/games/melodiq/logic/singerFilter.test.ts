import { describe, expect, it } from 'vitest';
import { withoutDisconnectedRemotes } from './singerFilter';

const local = { deviceId: '', profileId: 'a' };
const phone = (id: string) => ({ deviceId: id, profileId: id, isRemote: true });

describe('withoutDisconnectedRemotes', () => {
  it('drops phones that are no longer connected and keeps local singers', () => {
    expect(withoutDisconnectedRemotes([local, phone('p1'), phone('p2')], new Set(['p2']))).toEqual([
      local,
      phone('p2'),
    ]);
  });

  it('matches by profile id too', () => {
    const p = { deviceId: 'dev', profileId: 'prof', isRemote: true };
    expect(withoutDisconnectedRemotes([p], new Set(['prof']))).toEqual([p]);
  });

  it('keeps everything while the connected phones are unknown', () => {
    expect(withoutDisconnectedRemotes([phone('p1')], null)).toEqual([phone('p1')]);
  });
});
