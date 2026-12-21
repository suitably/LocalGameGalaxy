import { describe, expect, it } from 'vitest';
import { participantStatus } from './participantStatus';
import type { DrawPotPublicView, DrawRecord } from './api';

const pot = (over: Record<string, unknown> = {}): DrawPotPublicView =>
  ({
    closed: false,
    drawsLeft: null,
    remainingCount: 4,
    settings: { removeDrawn: false },
    ...over,
  }) as unknown as DrawPotPublicView;
const draw = [{}] as unknown as DrawRecord[];

describe('participantStatus', () => {
  it('shows nothing without a pot', () => {
    expect(participantStatus({ pot: null, draws: [], santa: false })).toBeNull();
  });
  it('santa who already drew is done, before the closed check', () => {
    expect(participantStatus({ pot: pot({ closed: true }), draws: draw, santa: true })?.key).toBe(
      'drawpot.participant.santaDone',
    );
  });
  it('closed pot warns', () => {
    expect(participantStatus({ pot: pot({ closed: true }), draws: [], santa: false })).toEqual({
      severity: 'warning',
      key: 'drawpot.participant.closed',
    });
  });
  it('empty pot only matters when drawn items are removed', () => {
    const p = pot({ remainingCount: 0, settings: { removeDrawn: true } });
    expect(participantStatus({ pot: p, draws: [], santa: false })?.key).toBe(
      'drawpot.participant.empty',
    );
    expect(
      participantStatus({ pot: pot({ remainingCount: 0 }), draws: [], santa: false }),
    ).toBeNull();
  });
  it('no draws left', () => {
    expect(participantStatus({ pot: pot({ drawsLeft: 0 }), draws: draw, santa: false })?.key).toBe(
      'drawpot.participant.noDrawsLeft',
    );
  });
  it('shows remaining draws only after the first draw', () => {
    expect(participantStatus({ pot: pot({ drawsLeft: 2 }), draws: draw, santa: false })).toEqual({
      severity: 'info',
      key: 'drawpot.participant.drawsLeft',
      params: { count: 2 },
    });
    expect(participantStatus({ pot: pot({ drawsLeft: 2 }), draws: [], santa: false })).toBeNull();
  });
  it('shows remaining count for non-santa removeDrawn pots', () => {
    const p = pot({ settings: { removeDrawn: true } });
    expect(participantStatus({ pot: p, draws: [], santa: false })?.params).toEqual({ count: 4 });
    expect(participantStatus({ pot: p, draws: [], santa: true })).toBeNull();
  });
});
