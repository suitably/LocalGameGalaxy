import { describe, expect, it } from 'vitest';
import { validateAndSanitizeGame, type RawTabletopGameInput } from '../gameValidator';

const LEGACY = 'https://cloud-1.steamusercontent.com/ugc/abc/';

describe('LH-3 validateAndSanitizeGame mutates its input', () => {
  it('does not rewrite the raw card frontContent URL in place', () => {
    const front = { type: 'image', value: LEGACY };
    const raw = {
      name: 'G',
      widgets: { c1: { id: 'c1', type: 'card', frontContent: front } },
    } as unknown as RawTabletopGameInput;
    const out = validateAndSanitizeGame(raw);
    expect(
      (out.widgets.c1 as unknown as { frontContent: { value: string } }).frontContent.value,
    ).toMatch(/^https:\/\/steamusercontent-a\.akamaihd\.net\//);
    expect(front.value).toBe(LEGACY);
  });
});

describe('LH-4 blank identifiers', () => {
  it('falls back to a slug when the id is only whitespace', () => {
    const out = validateAndSanitizeGame({ id: '   ', name: 'My Game' } as RawTabletopGameInput);
    expect(out.id).toBe('my-game');
  });

  it('falls back to the default name when the name is only whitespace', () => {
    const out = validateAndSanitizeGame({ name: '   ' } as RawTabletopGameInput);
    expect(out.name.length).toBeGreaterThan(0);
  });
});

describe('LH-5 player counts', () => {
  it('ignores NaN and fractional player counts', () => {
    const out = validateAndSanitizeGame({
      name: 'G',
      minPlayers: NaN,
      maxPlayers: 2.5,
    } as RawTabletopGameInput);
    expect(Number.isInteger(out.minPlayers)).toBe(true);
    expect(Number.isInteger(out.maxPlayers)).toBe(true);
  });
});
