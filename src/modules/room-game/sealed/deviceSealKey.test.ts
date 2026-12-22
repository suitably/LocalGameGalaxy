import { describe, expect, it, vi } from 'vitest';
import { SealChannel } from './sealChannel';

/** The module as a freshly loaded page has it (the pairs are cached per page). */
async function page() {
  vi.resetModules();
  return import('./deviceSealKey');
}

describe('the key of a device where IndexedDB fails', () => {
  it('survives a reload and still opens what was sealed for it', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const tab = new Map<string, string>();
    const sessionStorage = {
      getItem: (key: string) => tab.get(key) ?? null,
      setItem: (key: string, value: string) => void tab.set(key, value),
    };
    vi.stubGlobal('sessionStorage', sessionStorage);
    vi.stubGlobal('window', { sessionStorage });
    try {
      const first = await page();
      const key = await first.devicePublicKey('p1');
      expect(key).toBeTruthy();
      const other = new SealChannel(true);
      const box = await other.sealForDevice(key!, 'hello');

      const reloaded = await page();
      expect(await reloaded.devicePublicKey('p1')).toBe(key);
      const mine = new SealChannel(true, reloaded.deviceSealKeys('p1'));
      const from = await other.packedPublicKey();
      expect(await mine.openFromDevice(from!, box!)).toBe('hello');
      expect((await reloaded.deviceSealKeys('p1'))?.privateKey.extractable).toBe(false);
      expect(await reloaded.devicePublicKey('p2')).not.toBe(key);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
