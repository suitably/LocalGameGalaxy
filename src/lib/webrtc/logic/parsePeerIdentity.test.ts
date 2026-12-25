import { describe, it, expect } from 'vitest';
import { MAX_PEER_NAME_LENGTH, parsePeerIdentity } from './parsePeerIdentity';

const parse = (fields: Record<string, unknown>) =>
  parsePeerIdentity(JSON.parse(JSON.stringify({ type: 'identify', ...fields })));

const NOTHING = { name: undefined, hue: undefined, deviceId: undefined };

describe('parsePeerIdentity', () => {
  it('takes a valid identity and nothing else of the message', () => {
    expect(parse({ name: 'Ann', hue: 40, deviceId: 'd1', connectionId: 'c', x: 1 })).toEqual({
      name: 'Ann',
      hue: 40,
      deviceId: 'd1',
    });
  });

  it.each([
    ['objects', { a: 1 }],
    ['arrays', [1]],
    ['booleans', true],
    ['null', null],
    ['missing fields', undefined],
  ])('drops %s', (_label, value) => {
    expect(parse({ name: value, hue: value, deviceId: value })).toEqual(NOTHING);
  });

  it('drops numbers as name and device id, and strings as hue', () => {
    expect(parse({ name: 7, hue: '40', deviceId: 7 })).toEqual(NOTHING);
  });

  it('trims the name; a blank one counts as missing', () => {
    expect(parse({ name: '  Ann \n' }).name).toBe('Ann');
    expect(parse({ name: '   ' }).name).toBeUndefined();
  });

  it('cuts an oversized name', () => {
    expect(parse({ name: 'x'.repeat(1_000_000) }).name).toBe('x'.repeat(MAX_PEER_NAME_LENGTH));
  });

  it('never cuts an emoji in half', () => {
    const start = 'x'.repeat(MAX_PEER_NAME_LENGTH - 1);
    expect(parse({ name: `${start}🎤` }).name).toBe(start);
    expect(parse({ name: `${start.slice(1)}🎤` }).name).toBe(`${start.slice(1)}🎤`);
  });

  it.each([
    [0, 0],
    [359.5, 359.5],
    [360, 360], // the end of the phone's colour slider
    [400, 40],
    [-30, 330],
  ])('brings hue %d into the colour circle as %d', (hue, expected) => {
    expect(parse({ hue }).hue).toBe(expected);
  });

  it('drops a hue that is not finite', () => {
    expect(parsePeerIdentity({ hue: Infinity }).hue).toBeUndefined();
    expect(parsePeerIdentity({ hue: NaN }).hue).toBeUndefined();
  });

  it.each([
    'p_a1b2c3d',
    '3f2b8c1e-5d4a-4c6b-9e7f-0a1b2c3d4e5f',
    'dev_3f2b8c1e-5d4a-4c6b-9e7f-0a1b2c3d4e5f',
    'screen-3f2b8c1e-5d4a-4c6b-9e7f-0a1b2c3d4e5f',
  ])('keeps the device id %s that the app itself creates', (deviceId) => {
    expect(parse({ deviceId }).deviceId).toBe(deviceId);
  });

  it.each(['', 'a b', '<b>', 'a\n', 'x'.repeat(65)])('drops the device id %j', (deviceId) => {
    expect(parse({ deviceId }).deviceId).toBeUndefined();
  });
});
