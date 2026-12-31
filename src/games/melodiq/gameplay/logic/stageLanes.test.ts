import { describe, expect, it } from 'vitest';
import {
  computeGridLayout,
  isLaneRule,
  isPhoneScreen,
  laneRuleProblem,
  laneScope,
  playersInScope,
} from './stageLanes';

const base = { isClient: false, isPhone: false, hasTv: false, isMirror: false };
const player = (id: string, deviceId: string, isRemote: boolean) => ({
  config: { id, deviceId, isRemote },
});

describe('laneScope', () => {
  it('shows every lane on a laptop or tablet host', () => {
    expect(laneScope(base)).toEqual({ kind: 'all' });
  });

  it('shows only the own-microphone singers on a hosting phone without a TV', () => {
    expect(laneScope({ ...base, isPhone: true })).toEqual({ kind: 'local' });
  });

  it('keeps every lane on a hosting phone that streams to a TV', () => {
    expect(laneScope({ ...base, isPhone: true, hasTv: true })).toEqual({ kind: 'all' });
  });

  it('keeps every lane on the TV itself, whatever its screen reports', () => {
    expect(laneScope({ ...base, isPhone: true, isMirror: true })).toEqual({ kind: 'all' });
  });

  it('shows a phone client its own singer', () => {
    expect(laneScope({ ...base, isClient: true, isPhone: true, clientDeviceId: 'd1' })).toEqual({
      kind: 'device',
      deviceId: 'd1',
    });
  });
});

describe('playersInScope', () => {
  const players = [
    player('host-profile', 'mic-1', false),
    player('p-anna', 'phone-anna', true),
    player('phone-ben', 'phone-ben', true),
  ];

  it('returns everyone for the shared screen', () => {
    expect(playersInScope(players, { kind: 'all' })).toHaveLength(3);
  });

  it('returns the local-microphone singers for a hosting phone', () => {
    expect(playersInScope(players, { kind: 'local' }).map((p) => p.config.id)).toEqual([
      'host-profile',
    ]);
  });

  it('finds a phone by its device id, or by its id when it joined as a guest', () => {
    expect(
      playersInScope(players, { kind: 'device', deviceId: 'phone-anna' }).map((p) => p.config.id),
    ).toEqual(['p-anna']);
    expect(
      playersInScope(players, { kind: 'device', deviceId: 'phone-ben' }).map((p) => p.config.id),
    ).toEqual(['phone-ben']);
  });

  it('returns nobody for a phone that only watches', () => {
    expect(playersInScope(players, { kind: 'device', deviceId: 'other' })).toEqual([]);
  });
});

describe('isPhoneScreen', () => {
  it('is a touch device with a short side of at most 600 px', () => {
    expect(isPhoneScreen(true, 390, 844)).toBe(true);
    expect(isPhoneScreen(true, 844, 390)).toBe(true);
  });

  it('is not a tablet, a touch laptop or a desktop', () => {
    expect(isPhoneScreen(true, 820, 1180)).toBe(false);
    expect(isPhoneScreen(false, 390, 844)).toBe(false);
    expect(isPhoneScreen(true, 0, 0)).toBe(false);
  });
});

describe('computeGridLayout', () => {
  it('falls back to the auto grid for a rule without usable numbers', () => {
    expect(computeGridLayout(4, { 4: 'x-y' })).toEqual({ rows: [2, 2], columnWidthPercent: 50 });
  });

  it('puts the remainder in the last row', () => {
    expect(computeGridLayout(3)).toEqual({ rows: [2, 1], columnWidthPercent: 50 });
  });

  it('arranges the lanes itself when the rule has too few places (#2250)', () => {
    expect(computeGridLayout(3, { 3: '1.1' })).toEqual(computeGridLayout(3));
    expect(computeGridLayout(3, { 3: '1.1' }, true).rows).toEqual([1, 1, 1]);
  });

  it.each([
    ['1.2', [1, 2]],
    ['2.2', [2, 2]],
  ])('keeps the rule %j for 3 singers', (rule, rows) => {
    expect(computeGridLayout(3, { 3: rule })).toEqual({ rows, columnWidthPercent: 50 });
  });
});

describe('isLaneRule', () => {
  it.each(['1', '1.2', '2-2', '1.1.1', 'auto', '0'])('accepts %j', (rule) => {
    expect(isLaneRule(rule)).toBe(true);
  });

  it.each(['1fr 1fr', '1fr \n 1fr', '1.', '.2', '1,2', '1.0', '0.0', '-1', 'x-y', ' ', ''])(
    'rejects %j',
    (rule) => {
      expect(isLaneRule(rule)).toBe(false);
    },
  );
});

describe('laneRuleProblem', () => {
  it.each(['1.2', '2.2', '3', '1-1-1', 'auto', '0'])('has none for %j and 3 singers', (rule) => {
    expect(laneRuleProblem(rule, 3)).toBeNull();
  });

  it('names the places of a rule that has too few', () => {
    expect(laneRuleProblem('1.1', 3)).toEqual({ kind: 'tooFew', places: 2 });
  });

  it('reports a rule the stage does not understand as malformed, not as too small', () => {
    expect(laneRuleProblem('1.', 3)).toEqual({ kind: 'malformed' });
  });
});
