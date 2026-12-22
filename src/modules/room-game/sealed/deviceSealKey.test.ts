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

      const signer = await first.deviceSigner('p1');

      const reloaded = await page();
      expect(await reloaded.devicePublicKey('p1')).toBe(key);
      const signerAfter = await reloaded.deviceSigner('p1');
      expect(signerAfter?.identity).toEqual({ seal: key, sign: signer!.identity.sign });
      expect(signerAfter?.privateKey.extractable).toBe(false);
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

it('a record from before the signing keys gets one, which stays', async () => {
  const { generateSealKeyPair, packPublicKey } = await import('./sealCrypto');
  const pair = await generateSealKeyPair();
  const records = new Map<string, object>([['p1', { id: 'p1', pair, usedAt: Date.now() }]]);
  const db = {
    getAll: async () => [...records.values()],
    putItem: async (_: string, item: { id: string }) => void records.set(item.id, item),
    deleteByKey: async () => {},
  };
  vi.doMock('../../async-game', () => ({ createDatabaseExports: () => db }));
  try {
    const signer = await (await page()).deviceSigner('p1');
    expect(signer?.identity.seal).toBe(await packPublicKey(pair.publicKey));
    expect((await (await page()).deviceSigner('p1'))?.identity).toEqual(signer?.identity);
  } finally {
    vi.doUnmock('../../async-game');
  }
});

describe('the key of a device where only writing fails', () => {
  it('stays the stored key, and what a tab made before IndexedDB worked stays too', async () => {
    const tab = new Map<string, string>();
    const sessionStorage = {
      getItem: (key: string) => tab.get(key) ?? null,
      setItem: (key: string, value: string) => void tab.set(key, value),
    };
    vi.stubGlobal('sessionStorage', sessionStorage);
    vi.stubGlobal('window', { sessionStorage });
    const { generateSealKeyPair, packPublicKey } = await import('./sealCrypto');
    const pair = await generateSealKeyPair();
    const db = {
      getAll: vi.fn(async (): Promise<object[]> => [{ id: 'p1', pair, usedAt: 1 }]),
      putItem: vi.fn(() => Promise.reject(new Error('QuotaExceededError'))),
      deleteByKey: vi.fn(async () => {}),
    };
    vi.doMock('../../async-game', () => ({ createDatabaseExports: () => db }));
    try {
      const stored = await page();
      expect(await stored.devicePublicKey('p1')).toBe(await packPublicKey(pair.publicKey));
      expect(stored.isDeviceKeyTemporary('p1')).toBe(false);
      expect(tab.size).toBe(0);

      const second = await page();
      const inTab = await second.devicePublicKey('p2');
      expect(second.isDeviceKeyTemporary('p2')).toBe(true);
      // The device key and the signing key.
      expect(tab.size).toBe(2);
      db.putItem.mockResolvedValue(undefined as never);
      expect(await (await page()).devicePublicKey('p2')).toBe(inTab);
    } finally {
      vi.doUnmock('../../async-game');
      vi.unstubAllGlobals();
    }
  });
});
