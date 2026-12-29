import { afterEach, describe, expect, it, vi } from 'vitest';
import { SILENCE_LIMIT_MS } from '../../../lib/companion/companionRequest';
import { silentServer } from '../../../lib/companion/testing/silentServer';
import { fetchAndRecolorSvg, recolorSvgDataUri, recolorSvgText } from './svgColorUtils';

const tpl =
  '<svg><rect fill="#primaryColor" stroke="#borderColor" stroke-width="#borderWidth"/></svg>';

describe('recolorSvgText', () => {
  it('replaces all placeholders with defaults for the border', () => {
    expect(recolorSvgText(tpl, '#ff0000')).toBe(
      '<svg><rect fill="#ff0000" stroke="#000000" stroke-width="2"/></svg>',
    );
  });
  it('replaces every occurrence and honours custom border', () => {
    expect(recolorSvgText('#primaryColor #primaryColor', 'red', 'blue', '5')).toBe('red red');
    expect(recolorSvgText(tpl, 'red', 'blue', '5')).toContain('stroke="blue" stroke-width="5"');
  });
});

describe('recolorSvgDataUri', () => {
  const encode = (s: string) => 'data:image/svg+xml;base64,' + btoa(s);
  it('returns null for non-SVG data URIs', () => {
    expect(recolorSvgDataUri('data:image/png;base64,AAA', 'red')).toBeNull();
  });
  it('recolors base64 and url-encoded SVGs', () => {
    const fromB64 = recolorSvgDataUri(encode(tpl), '#123456')!;
    expect(decodeURIComponent(fromB64.split(',')[1])).toContain('fill="#123456"');
    const plain = 'data:image/svg+xml;utf8,' + encodeURIComponent(tpl);
    expect(decodeURIComponent(recolorSvgDataUri(plain, '#654321')!.split(',')[1])).toContain(
      'fill="#654321"',
    );
  });
  it('returns the input when there is nothing to recolor', () => {
    const uri = encode('<svg><rect fill="red"/></svg>');
    expect(recolorSvgDataUri(uri, 'blue')).toBe(uri);
  });
  it('returns the input on undecodable data', () => {
    const bad = 'data:image/svg+xml;base64,@@@not-base64@@@';
    expect(recolorSvgDataUri(bad, 'blue')).toBe(bad);
  });
});

describe('fetchAndRecolorSvg', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('does not fetch non-SVG URLs', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    expect(await fetchAndRecolorSvg('https://x/y.png', 'red')).toBe('https://x/y.png');
    expect(f).not.toHaveBeenCalled();
  });
  it('fetches, recolors and caches an SVG URL', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, text: async () => tpl });
    vi.stubGlobal('fetch', f);
    const url = 'https://x/token-cache-test.svg';
    const a = await fetchAndRecolorSvg(url, '#abcdef');
    expect(decodeURIComponent(a.split(',')[1])).toContain('fill="#abcdef"');
    expect(await fetchAndRecolorSvg(url, '#abcdef')).toBe(a);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('falls back to the url on HTTP errors, network errors or non-SVG bodies', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    expect(await fetchAndRecolorSvg('https://x/a.svg', 'red')).toBe('https://x/a.svg');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('net')));
    expect(await fetchAndRecolorSvg('https://x/b.svg', 'red')).toBe('https://x/b.svg');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, text: async () => 'html' }));
    expect(await fetchAndRecolorSvg('https://x/c.svg?v=1', 'red')).toBe('https://x/c.svg?v=1');
  });
  it('falls back to the url when the server stays silent (#2307)', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', silentServer());
    const src = fetchAndRecolorSvg('https://x/silent.svg', 'red');
    await vi.advanceTimersByTimeAsync(SILENCE_LIMIT_MS);
    vi.useRealTimers();
    expect(await src).toBe('https://x/silent.svg');
  });
});
