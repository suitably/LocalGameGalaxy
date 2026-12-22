import { describe, expect, it, vi } from 'vitest';
import { DeviceSeals, OLD_APP_GONE_MS } from './deviceSeals';
import { SealChannel } from './sealChannel';

/** Three devices that know each other, in the channel `c`. */
async function devices() {
  const ids = ['a', 'b', 'c'] as const;
  const seals = Object.fromEntries(ids.map((id) => [id, new SealChannel(true)]));
  const keys: Record<string, string> = {};
  for (const id of ids) keys[id] = (await seals[id].packedPublicKey())!;
  const as = (myId: string, device: string, known = keys) => {
    const made = new DeviceSeals({ seals: seals[device], myId, channel: 'c' });
    made.setKnownKeys(known);
    return made;
  };
  return { as, keys };
}

describe('what a box says about itself has to fit', () => {
  it('opens for its kind only', async () => {
    const { as } = await devices();
    const box = await as('a', 'a').seal('action', 'b', 1);
    expect(await as('b', 'b').open('action', 'a', box)).toBe(1);
    expect(await as('b', 'b').open('views', 'a', box)).toBeNull();
  });

  it('is not from a player who shares the device key with the sender', async () => {
    const { as, keys } = await devices();
    const box = await as('a', 'a').seal('action', 'b', 1);
    // `c` repeats the public key of `a`: the box opens with it, but it is not from `c`.
    expect(await as('b', 'b', { ...keys, c: keys.a }).open('action', 'c', box)).toBeNull();
  });

  it('is not for its sender, or for another player on the same device', async () => {
    const { as, keys } = await devices();
    const box = await as('a', 'a').seal('action', 'b', 1);
    // Sent back to `a` as if `b` had made it.
    expect(await as('a', 'a').open('action', 'b', box)).toBeNull();
    expect(await as('c', 'b', keys).open('action', 'a', box)).toBeNull();
  });
});

it('notices an app that announces its key in the old form, until it is updated', async () => {
  const onKey = vi.fn();
  const { keys } = await devices();
  const made = new DeviceSeals({ seals: new SealChannel(true), myId: 'a', channel: 'c', onKey });
  made.heard('b', { kty: 'EC' });
  expect([made.hearsOldApp, made.keyOf('b')]).toEqual([true, undefined]);
  expect(onKey).not.toHaveBeenCalled();
  made.heard('b', keys.b);
  expect(made.hearsOldApp).toBe(false);
});

it('forgets an old app that is not heard any more', () => {
  const made = new DeviceSeals({ seals: new SealChannel(true), myId: 'a', channel: 'c' });
  const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
  try {
    made.heard('b', { kty: 'EC' });
    clock.mockReturnValue(1_000_000 + OLD_APP_GONE_MS - 1);
    expect(made.hearsOldApp).toBe(true);
    clock.mockReturnValue(1_000_000 + OLD_APP_GONE_MS);
    expect(made.hearsOldApp).toBe(false);
  } finally {
    clock.mockRestore();
  }
});
