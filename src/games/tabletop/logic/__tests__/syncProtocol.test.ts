import { describe, it, expect } from 'vitest';
import type { TabletopAction } from '../tabletopReducer';
import {
  acceptIntent,
  classifyDelta,
  containsRedactedWidget,
  isSyncedIntent,
  resolveSenderSeat,
  seatKeyMissing,
  senderIsSpectator,
  isTabletopSyncEnvelope,
} from '../syncProtocol';

const game = { table: { width: 1000, height: 800 }, widgets: {}, hiddenZones: {} };
const player = { spectator: false, seat: 0 };
const spectator = { spectator: true, seat: null };

describe('syncProtocol (#449)', () => {
  it('applies the next delta, ignores duplicates and waits for the first snapshot', () => {
    const last = { host: 'tv', seq: 3 };
    expect(classifyDelta(last, 4, 'tv')).toBe('apply');
    expect(classifyDelta(last, 3, 'tv')).toBe('ignore');
    expect(classifyDelta(last, 2, 'tv')).toBe('ignore');
  });

  it('asks for a snapshot when a delta was missed', () => {
    expect(classifyDelta({ host: 'tv', seq: 3 }, 5, 'tv')).toBe('resync');
  });

  it('asks for a snapshot of a host it has none of (opened first, host reloaded, #924)', () => {
    expect(classifyDelta(null, 7, 'tv')).toBe('resync');
    // the reloaded host counts from 1 again and has a new sender id
    expect(classifyDelta({ host: 'tv', seq: 40 }, 2, 'tv2')).toBe('resync');
  });

  it('sends the seat key again only when the host cannot seal for this seat (#924)', () => {
    const hostKey = { kty: 'EC' };
    expect(seatKeyMissing(1, { hostKey, keyedSeats: [] })).toBe(true);
    expect(seatKeyMissing(1, { hostKey, keyedSeats: [0] })).toBe(true);
    expect(seatKeyMissing(1, { hostKey, keyedSeats: [0, 1] })).toBe(false);
    expect(seatKeyMissing(null, { hostKey, keyedSeats: [] })).toBe(false);
    // no sealing on the host, or an older host without the list
    expect(seatKeyMissing(1, { keyedSeats: [] })).toBe(false);
    expect(seatKeyMissing(1, { hostKey })).toBe(false);
  });

  it('sends game actions as intents but keeps local-only ones on the device', () => {
    expect(isSyncedIntent({ type: 'MOVE_WIDGET', payload: { id: 'a', x: 1, y: 2 } })).toBe(true);
    expect(isSyncedIntent({ type: 'ROLL_DIE', payload: { dieId: 'd' } })).toBe(true);
    expect(isSyncedIntent({ type: 'FINISH_ANIMATION', payload: { animationId: 'x' } })).toBe(false);
    expect(isSyncedIntent({ type: 'APPLY_REMOTE_DELTA', payload: { widgets: {} } })).toBe(false);
  });

  it('rejects every mutating intent from a spectator and accepts them from players', () => {
    const mutating: TabletopAction[] = [
      { type: 'MOVE_WIDGET', payload: { id: 'a', x: 1, y: 2 } },
      { type: 'FLIP_CARD', payload: { cardId: 'c' } },
      { type: 'DRAW_CARD', payload: { deckId: 'd' } },
      { type: 'SHUFFLE_DECK', payload: { deckId: 'd' } },
      { type: 'ROLL_DIE', payload: { dieId: 'd' } },
      { type: 'UPDATE_COUNTER', payload: { counterId: 'c', delta: 1 } },
    ];
    for (const action of mutating) {
      expect(acceptIntent(action, spectator, game)).toBe(false);
      expect(acceptIntent(action, player, game)).toBe(true);
    }
    // editor actions are host-only for players too (#685)
    const del: TabletopAction = { type: 'DELETE_WIDGETS', payload: { ids: ['a'] } };
    expect(acceptIntent(del, spectator, game)).toBe(false);
    expect(acceptIntent(del, player, game)).toBe(false);
  });

  it('never accepts device-local actions as intents', () => {
    expect(
      acceptIntent({ type: 'FINISH_ANIMATION', payload: { animationId: 'x' } }, player, game),
    ).toBe(false);
  });

  it('takes the spectator role from the host roster, not from the sender (#550)', () => {
    const roster = [{ id: 'p1' }, { id: 'p2', spectator: true }];
    expect(senderIsSpectator({ claimed: false, playerId: 'p1', roster })).toBe(false);
    // a spectator cannot opt out by leaving the flag off
    expect(senderIsSpectator({ claimed: false, playerId: 'p2', roster })).toBe(true);
    // unknown or missing player id with a roster: read-only
    expect(senderIsSpectator({ claimed: false, playerId: 'x', roster })).toBe(true);
    expect(senderIsSpectator({ claimed: false, roster })).toBe(true);
    // the own claim can only restrict
    expect(senderIsSpectator({ claimed: true, playerId: 'p1', roster })).toBe(true);
    // no party: the claim decides
    expect(senderIsSpectator({ claimed: false, roster: null })).toBe(false);
    expect(senderIsSpectator({ claimed: true, roster: null })).toBe(true);
  });

  it('rejects intents that carry a blanked hidden-zone copy (#551)', () => {
    const blank = {
      id: 'c',
      type: 'card',
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      zIndex: 1,
      redacted: true,
    };
    const add = { type: 'ADD_WIDGETS', payload: { widgets: [blank] } } as unknown as TabletopAction;
    expect(containsRedactedWidget(add)).toBe(true);
    expect(acceptIntent(add, player, game)).toBe(false);
    const move: TabletopAction = { type: 'MOVE_WIDGET', payload: { id: 'c', x: 1, y: 2 } };
    expect(acceptIntent(move, player, game)).toBe(true);
  });

  it('attributes the seat a device joined with, not a later claim (#685)', () => {
    expect(resolveSenderSeat(1, 0)).toBe(1);
    expect(resolveSenderSeat(undefined, 0)).toBe(0);
    expect(resolveSenderSeat(undefined, undefined)).toBeNull();
  });
});

describe('isTabletopSyncEnvelope', () => {
  const envelope = {
    type: 'TABLETOP_SYNC',
    roomId: 'ROOM',
    senderId: 'p1',
    action: { type: 'RETURN_TO_LOBBY' },
    timestamp: 1,
  };

  it('accepts a tabletop envelope', () => {
    expect(isTabletopSyncEnvelope(envelope)).toBe(true);
  });

  it('rejects other shapes that could arrive over the room star', () => {
    expect(isTabletopSyncEnvelope(null)).toBe(false);
    expect(isTabletopSyncEnvelope('TABLETOP_SYNC')).toBe(false);
    expect(isTabletopSyncEnvelope({ ...envelope, type: 'PARTY_PRESENCE' })).toBe(false);
    expect(isTabletopSyncEnvelope({ ...envelope, senderId: 7 })).toBe(false);
    expect(isTabletopSyncEnvelope({ ...envelope, action: 'x' })).toBe(false);
  });
});
