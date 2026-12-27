import { describe, expect, it } from 'vitest';
import { isAviMedia, resolveSiblingMediaUrl, withHelperToken } from './mediaUrls';

const HELPER = 'http://helper:3000';

describe('resolveSiblingMediaUrl', () => {
  it('replaces the file name of the path parameter', () => {
    expect(
      resolveSiblingMediaUrl('http://h/media?path=Songs/A/a.mp3', 'a.mp4', HELPER, 'http://x'),
    ).toBe('http://h/media?path=Songs%2FA%2Fa.mp4');
  });

  it('returns undefined without a path parameter', () => {
    expect(
      resolveSiblingMediaUrl('http://h/media?x=1', 'a.mp4', HELPER, 'http://x'),
    ).toBeUndefined();
  });

  it('resolves a relative URL against the helper', () => {
    expect(resolveSiblingMediaUrl('media?path=A/a.mp3', 'b.mp3', HELPER, 'http://x')).toBe(
      'http://helper:3000/media?path=A%2Fb.mp3',
    );
  });

  it('resolves a root-relative URL against the page origin on port 3000', () => {
    expect(resolveSiblingMediaUrl('/media?path=A/a.mp3', 'b.mp3', HELPER, 'http://lan:3000')).toBe(
      'http://lan:3000/media?path=A%2Fb.mp3',
    );
  });

  it('resolves a root-relative URL against the helper on other origins', () => {
    expect(
      resolveSiblingMediaUrl('/media?path=A/a.mp3', 'b.mp3', HELPER, 'http://localhost:5173'),
    ).toBe('http://helper:3000/media?path=A%2Fb.mp3');
  });

  it('throws on an invalid URL', () => {
    expect(() => resolveSiblingMediaUrl('http://', 'a', HELPER, 'http://x')).toThrow();
  });
});

describe('withHelperToken', () => {
  it('appends with ? or &', () => {
    expect(withHelperToken('http://h/media', 't')).toBe('http://h/media?token=t');
    expect(withHelperToken('http://h/media?path=a', 't')).toBe('http://h/media?path=a&token=t');
  });

  it('encodes a token with reserved characters (#1509)', () => {
    const url = withHelperToken('http://h/media?path=a', 'a&b#c+d %');
    expect(new URL(url).searchParams.get('token')).toBe('a&b#c+d %');
    expect(new URL(url).searchParams.get('path')).toBe('a');
  });

  it('leaves URLs unchanged when not applicable', () => {
    expect(withHelperToken('http://h/media?token=x', 't')).toBe('http://h/media?token=x');
    expect(withHelperToken('http://h/other', 't')).toBe('http://h/other');
    expect(withHelperToken('http://h/media', '')).toBe('http://h/media');
  });
});

describe('isAviMedia', () => {
  it('detects AVI by extension or MIME type', () => {
    expect(isAviMedia('clip.avi', '')).toBe(true);
    expect(isAviMedia('', 'video/x-msvideo')).toBe(true);
    expect(isAviMedia('', 'video/avi')).toBe(true);
  });

  it('rejects other video files', () => {
    expect(isAviMedia('clip.mp4', 'video/mp4')).toBe(false);
    expect(isAviMedia('', '')).toBe(false);
  });
});
