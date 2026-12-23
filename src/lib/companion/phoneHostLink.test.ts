import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  createPhoneHostLink,
  PhoneHostDisconnectedError,
  type PhoneApiRequest,
} from './phoneHostLink';

describe('phoneHostLink', () => {
  let originalWindow: typeof globalThis.window;
  let fakeWindow: { __melodiq_rtc_connected?: boolean };

  beforeEach(() => {
    vi.useFakeTimers();
    originalWindow = globalThis.window;
    fakeWindow = {};
    (globalThis as unknown as { window: unknown }).window = fakeWindow;
  });

  afterEach(() => {
    vi.useRealTimers();
    (globalThis as unknown as { window: unknown }).window = originalWindow;
  });

  const setup = (connected = true) => {
    const link = createPhoneHostLink();
    const sent: PhoneApiRequest[] = [];
    link.setSender((m) => sent.push(m));
    if (connected) link.setConnected(true);
    return { link, sent };
  };

  it('wait resolves at once when connected', async () => {
    const { link } = setup();
    await expect(link.waitForConnection()).resolves.toBeUndefined();
  });

  it('wait resolves on a later connect', async () => {
    const { link } = setup(false);
    const p = link.waitForConnection();
    link.setConnected(true);
    await expect(p).resolves.toBeUndefined();
  });

  it('wait times out with the exact message', async () => {
    const { link } = setup(false);
    const p = link.waitForConnection(1000);
    const assertion = expect(p).rejects.toThrow('WebRTC connection timeout');
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it('request resolves with data on 2xx', async () => {
    const { link, sent } = setup();
    const p = link.request('/api/songs', { method: 'GET' });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      type: 'api_request',
      path: '/api/songs',
      options: { method: 'GET' },
    });
    link.deliverResponse({ reqId: sent[0].reqId, status: 200, data: { ok: 1 } });
    await expect(p).resolves.toEqual({ ok: 1 });
  });

  it('request rejects with the error or a default message on non-2xx', async () => {
    const { link, sent } = setup();
    const p1 = link.request('/a', {});
    link.deliverResponse({ reqId: sent[0].reqId, status: 404, error: 'Not found' });
    await expect(p1).rejects.toThrow('Not found');
    const p2 = link.request('/b', {});
    link.deliverResponse({ reqId: sent[1].reqId, status: 500 });
    await expect(p2).rejects.toThrow('API Request Failed');
  });

  it('a synchronous response from the sender works', async () => {
    const link = createPhoneHostLink();
    link.setConnected(true);
    link.setSender((m) => link.deliverResponse({ reqId: m.reqId, status: 200, data: 'x' }));
    await expect(link.request('/a', {})).resolves.toBe('x');
  });

  it('request times out and a late response is a no-op', async () => {
    const { link, sent } = setup();
    const p = link.request('/a', {}, 500);
    const assertion = expect(p).rejects.toThrow('API Request Timeout');
    await vi.advanceTimersByTimeAsync(500);
    await assertion;
    expect(() =>
      link.deliverResponse({ reqId: sent[0].reqId, status: 200, data: 1 }),
    ).not.toThrow();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sends nothing without a sender or a connection; the timeout rejects', async () => {
    const link = createPhoneHostLink();
    const sent: PhoneApiRequest[] = [];
    link.setConnected(true);
    const p1 = link.request('/a', {}, 100);
    const a1 = expect(p1).rejects.toThrow('API Request Timeout');
    await vi.advanceTimersByTimeAsync(100);
    link.setSender((m) => sent.push(m));
    link.setConnected(false);
    const p2 = link.request('/b', {}, 100);
    const a2 = expect(p2).rejects.toThrow('API Request Timeout');
    await vi.advanceTimersByTimeAsync(100);
    await a1;
    await a2;
    expect(sent).toHaveLength(0);
  });

  it('a dropped connection rejects the open requests at once (#1301)', async () => {
    const { link, sent } = setup();
    const p = link.request('/a', {});
    const assertion = expect(p).rejects.toThrow(PhoneHostDisconnectedError);
    link.setConnected(false);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
    link.setConnected(true);
    const next = link.request('/a', {});
    link.deliverResponse({ reqId: sent[1].reqId, status: 200, data: 1 });
    await expect(next).resolves.toBe(1);
  });

  it('a response for an unknown id is a no-op', () => {
    const { link } = setup();
    expect(() => link.deliverResponse({ reqId: 'nope', status: 200 })).not.toThrow();
  });

  it('sender cleanup only clears its own sender', () => {
    const link = createPhoneHostLink();
    link.setConnected(true);
    const first = vi.fn();
    const second = vi.fn();
    const clearFirst = link.setSender(first);
    link.setSender(second);
    clearFirst();
    void link.request('/a', {}, 10).catch(() => {});
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it('connect listener can unsubscribe', () => {
    const link = createPhoneHostLink();
    const listener = vi.fn();
    const off = link.onConnected(listener);
    link.setConnected(true);
    off();
    link.setConnected(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('mirrors the state to the window global', () => {
    const link = createPhoneHostLink();
    link.setConnected(true);
    expect(fakeWindow.__melodiq_rtc_connected).toBe(true);
    expect(link.isConnected()).toBe(true);
    link.setConnected(false);
    expect(fakeWindow.__melodiq_rtc_connected).toBe(false);
  });
});
