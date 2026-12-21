import { describe, it, expect } from 'vitest';
import { filterTrackerUrls } from './trackerProtocol';

describe('filterTrackerUrls (audit)', () => {
  const publicPage = { isSecure: true, hostname: 'games.nexumia.de' };

  it('keeps a public tracker whose host merely contains "localhost" in its name', () => {
    expect(filterTrackerUrls(['wss://localhost-tracker.example.org'], publicPage)).toEqual([
      'wss://localhost-tracker.example.org',
    ]);
  });

  it('keeps a public tracker whose port merely starts with 8000 (not :8000)', () => {
    expect(filterTrackerUrls(['wss://tracker.example.org:80001/announce'], publicPage)).toEqual([
      'wss://tracker.example.org:80001/announce',
    ]);
  });
});
