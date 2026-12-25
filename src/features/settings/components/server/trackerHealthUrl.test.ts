import { describe, expect, it } from 'vitest';
import { trackerHealthUrl } from './trackerHealthUrl';

describe('trackerHealthUrl', () => {
  it.each([
    ['ws://host:8000', 'http://host:8000/health'],
    ['wss://host', 'https://host/health'],
    ['WSS://host/path/', 'https://host/path/health'],
    ['ws://[::1]:8000', 'http://[::1]:8000/health'],
  ])('asks %s at %s', (tracker, health) => expect(trackerHealthUrl(tracker)).toBe(health));
});
