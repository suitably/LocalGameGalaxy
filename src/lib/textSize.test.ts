import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyTextSize,
  currentTextScale,
  loadTextSize,
  parseTextSize,
  saveTextSize,
} from './textSize';

describe('text size', () => {
  const style = { fontSize: '' };
  beforeEach(() => vi.stubGlobal('document', { documentElement: { style } }));
  afterEach(() => {
    saveTextSize('standard');
    vi.unstubAllGlobals();
  });

  it('falls back to the standard size', () => {
    expect(parseTextSize(null)).toBe('standard');
    expect(parseTextSize('huge')).toBe('standard');
    expect(loadTextSize()).toBe('standard');
  });

  it('saves the choice and scales the root font size', () => {
    saveTextSize('xlarge');
    expect(loadTextSize()).toBe('xlarge');
    expect(currentTextScale()).toBe(1.3);
    expect(style.fontSize).toBe('130%');
    applyTextSize('standard');
    expect(style.fontSize).toBe('');
  });
});
