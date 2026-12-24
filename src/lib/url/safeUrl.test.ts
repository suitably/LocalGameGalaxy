import { describe, expect, it } from 'vitest';
import { normalizeServerUrl, safeHttpLink, safeMediaSrc } from './safeUrl';

describe('normalizeServerUrl', () => {
  it('keeps http and https base URLs and trims the trailing slash', () => {
    expect(normalizeServerUrl(' http://server.example:3000/ ')).toBe('http://server.example:3000');
    expect(normalizeServerUrl('https://server.example/base//')).toBe('https://server.example/base');
  });

  it('drops query and fragment', () => {
    expect(normalizeServerUrl('https://server.example/a?x=1#y')).toBe('https://server.example/a');
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'ftp://server.example',
    'server.example:3000',
    '//server.example',
    'https://user:secret@server.example',
    '',
    '   ',
  ])('rejects %s', (value) => {
    expect(normalizeServerUrl(value)).toBeNull();
  });

  it('rejects missing values', () => {
    expect(normalizeServerUrl(null)).toBeNull();
    expect(normalizeServerUrl(undefined)).toBeNull();
  });
});

describe('safeHttpLink', () => {
  it('keeps query and fragment of an http(s) link', () => {
    const link = 'https://a.example/party?x=1#/party?room=R&key=K';
    expect(safeHttpLink(link)).toBe(link);
    expect(safeHttpLink('http://192.168.0.2:5173/party')).toBe('http://192.168.0.2:5173/party');
  });

  it('rejects other schemes, credentials, relative links and non-strings', () => {
    for (const raw of ['blob:https://a.example/1', 'https://u:p@a.example', '/party', null, 7]) {
      expect(safeHttpLink(raw)).toBeNull();
    }
  });
});

describe('safeMediaSrc', () => {
  const base = 'https://app.example/play/';

  it('passes http, https and blob URLs', () => {
    expect(safeMediaSrc('http://server.example:3000/raw/a.mp3?token=t', base)).toBe(
      'http://server.example:3000/raw/a.mp3?token=t',
    );
    expect(safeMediaSrc('blob:https://app.example/1234', base)).toBe(
      'blob:https://app.example/1234',
    );
  });

  it('resolves relative URLs against the base', () => {
    expect(safeMediaSrc('songs/a.mp3', base)).toBe('https://app.example/play/songs/a.mp3');
  });

  it.each(['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:x'])(
    'rejects %s',
    (value) => {
      expect(safeMediaSrc(value, base)).toBeUndefined();
    },
  );

  it('returns undefined for empty values', () => {
    expect(safeMediaSrc(undefined, base)).toBeUndefined();
    expect(safeMediaSrc(null, base)).toBeUndefined();
    expect(safeMediaSrc('', base)).toBeUndefined();
  });
});
