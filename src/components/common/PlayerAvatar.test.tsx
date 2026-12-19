import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlayerAvatar } from './PlayerAvatar';

describe('PlayerAvatar', () => {
  it('renders the upper-cased initial', () => {
    expect(renderToStaticMarkup(<PlayerAvatar name="anna" color="#123456" />)).toContain('>A<');
  });

  it('uses the fallback for empty names', () => {
    expect(renderToStaticMarkup(<PlayerAvatar name="" />)).toContain('>?<');
    expect(renderToStaticMarkup(<PlayerAvatar name={undefined} fallback="-" />)).toContain('>-<');
  });

  it('keeps emoji whole', () => {
    expect(renderToStaticMarkup(<PlayerAvatar name="🎲 Dice" />)).toContain('>🎲<');
  });
});
