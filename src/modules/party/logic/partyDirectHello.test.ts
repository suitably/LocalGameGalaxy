import { describe, expect, it } from 'vitest';
import { generateRoomKey } from '../../sync';
import { admitDirectHello, createDirectHello } from './partyDirectHello';

describe('direct hello', () => {
  it('admits a guest that holds the room key', async () => {
    const key = generateRoomKey();
    const hello = await createDirectHello('room1', 'anna', key);
    expect(JSON.stringify(hello).length).toBeLessThan(2000);
    expect(await admitDirectHello(JSON.parse(JSON.stringify(hello)), 'room1', key)).toBe('anna');
  });

  it('rejects another key, another room, a borrowed proof and malformed hellos', async () => {
    const key = generateRoomKey();
    const hello = await createDirectHello('room1', 'anna', key);
    expect(await admitDirectHello(hello, 'room1', generateRoomKey())).toBeNull();
    expect(await admitDirectHello(hello, 'room2', key)).toBeNull();
    expect(await admitDirectHello({ ...hello, id: 'eve' }, 'room1', key)).toBeNull();
    expect(await admitDirectHello({ room: 'room1', id: 'anna' }, 'room1', key)).toBeNull();
    expect(await admitDirectHello({ room: 'room1', id: '' }, 'room1', null)).toBeNull();
    expect(await admitDirectHello({ room: 'room1', id: 'x'.repeat(65) }, 'room1', null)).toBeNull();
    expect(await admitDirectHello('hello', 'room1', key)).toBeNull();
    expect(await admitDirectHello(null, 'room1', key)).toBeNull();
  });

  it('admits by room id when the room has no key', async () => {
    const hello = await createDirectHello('room1', 'anna', null);
    expect(hello.proof).toBeUndefined();
    expect(await admitDirectHello(hello, 'room1', null)).toBe('anna');
    expect(await admitDirectHello(hello, 'other', null)).toBeNull();
  });
});
