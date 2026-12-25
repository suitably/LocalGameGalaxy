import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  asWrappedSignal,
  classifyClientMessage,
  classifyHostDataMessage,
  isForwardableSignal,
  isHostHelloFor,
  isTrackerIdentify,
  startsNewConnection,
  trackerPeerKey,
} from './messageRouting';

afterEach(() => vi.restoreAllMocks());

describe('trackerPeerKey', () => {
  it('prefers id, then _id, then channelName', () => {
    expect(trackerPeerKey({ id: 'a', _id: 'b', channelName: 'c' })).toBe('a');
    expect(trackerPeerKey({ _id: 'b', channelName: 'c' })).toBe('b');
    expect(trackerPeerKey({ channelName: 'c' })).toBe('c');
  });

  it('falls back to a random string', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(trackerPeerKey({})).toBe((0.5).toString(36));
  });
});

describe('tracker channel messages', () => {
  it('asWrappedSignal needs both connectionId and signal', () => {
    expect(asWrappedSignal({ connectionId: 'c', signal: { type: 'offer' } })).toEqual({
      connectionId: 'c',
      signal: { type: 'offer' },
    });
    expect(asWrappedSignal({ connectionId: 'c' })).toBeNull();
    expect(asWrappedSignal({ signal: { type: 'offer' } })).toBeNull();
  });

  it.each([
    ['an object', { a: 1 }],
    ['an array', ['c']],
    ['a number', 7],
    ['a string that is too long', 'c'.repeat(65)],
    ['a string with other characters', 'c\nd'],
  ])('ignores a connection id that is %s (#1816)', (_, connectionId) => {
    // As it comes off the wire: parsed JSON without a type
    const msg = JSON.parse(JSON.stringify({ connectionId, signal: { type: 'offer' } }));
    expect(asWrappedSignal(msg)).toBeNull();
    expect(isTrackerIdentify({ ...msg, type: 'identify' })).toBe(false);
  });

  it('takes a connection id of 64 characters', () => {
    const msg = { connectionId: 'c'.repeat(64), signal: { type: 'offer' as const } };
    expect(asWrappedSignal(msg)).toEqual(msg);
  });

  it('isTrackerIdentify needs the connection id', () => {
    expect(isTrackerIdentify({ type: 'identify', connectionId: 'c' })).toBe(true);
    expect(isTrackerIdentify({ type: 'identify' })).toBe(false);
    expect(isTrackerIdentify({ type: 'other', connectionId: 'c' })).toBe(false);
  });

  it('only an offer for another connection starts a new data peer', () => {
    expect(startsNewConnection({ type: 'offer' }, 'c2', 'c1')).toBe(true);
    expect(startsNewConnection({ type: 'offer' }, 'c1', 'c1')).toBe(false);
    expect(startsNewConnection({ type: 'offer' }, 'c1', undefined)).toBe(true);
    expect(startsNewConnection({ candidate: {} }, 'c2', 'c1')).toBe(false);
  });

  it('answers are not forwarded to the host data peer', () => {
    expect(isForwardableSignal({ type: 'answer' })).toBe(false);
    expect(isForwardableSignal({ type: 'offer' })).toBe(true);
    expect(isForwardableSignal({ candidate: {} })).toBe(true);
  });

  it('isHostHelloFor matches the party', () => {
    expect(isHostHelloFor({ type: 'host_hello', partyId: 'p' }, 'p')).toBe(true);
    expect(isHostHelloFor({ type: 'host_hello', partyId: 'q' }, 'p')).toBe(false);
    expect(isHostHelloFor({ type: 'host_hello', partyId: 'p' }, null)).toBe(false);
    expect(isHostHelloFor({ type: 'client_probe', partyId: 'p' }, 'p')).toBe(false);
  });
});

describe('classifyHostDataMessage', () => {
  it('splits heartbeat, identify and application messages', () => {
    expect(classifyHostDataMessage({ type: 'pong', t: 5 })).toEqual({ kind: 'pong', t: 5 });
    expect(classifyHostDataMessage({ type: 'ping', t: 5 })).toEqual({ kind: 'heartbeat' });
    expect(classifyHostDataMessage({ type: 'pong', t: '5' })).toEqual({ kind: 'heartbeat' });
    expect(classifyHostDataMessage({ type: 'pong' })).toEqual({ kind: 'heartbeat' });
    const identify = { type: 'identify', name: 'Ann' };
    expect(classifyHostDataMessage(identify)).toEqual({ kind: 'identify', msg: identify });
    const pitch = { type: 'pitch', seq: 1 };
    expect(classifyHostDataMessage(pitch)).toEqual({ kind: 'app', msg: pitch });
    expect(classifyHostDataMessage({ foo: 1 })).toEqual({ kind: 'app', msg: { foo: 1 } });
  });
});

describe('classifyClientMessage', () => {
  it('takes signals of its own connection only', () => {
    const signal = { type: 'answer' as const };
    expect(classifyClientMessage({ connectionId: 'c1', signal }, 'c1')).toEqual({
      kind: 'signal',
      signal,
    });
    expect(classifyClientMessage({ connectionId: 'c2', signal }, 'c1').kind).toBe('app');
  });

  it('answers pings with a numeric t, swallows pongs, forwards the rest', () => {
    expect(classifyClientMessage({ type: 'ping', t: 7 }, 'c1')).toEqual({ kind: 'ping', t: 7 });
    expect(classifyClientMessage({ type: 'pong', t: 7 }, 'c1')).toEqual({ kind: 'pong' });
    expect(classifyClientMessage({ type: 'ping', t: 'x' }, 'c1').kind).toBe('app');
    const state = { type: 'game_state_update' };
    expect(classifyClientMessage(state, 'c1')).toEqual({ kind: 'app', msg: state });
  });
});
