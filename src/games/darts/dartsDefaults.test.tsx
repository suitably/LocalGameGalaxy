// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../lib/i18n';
import { useDartsGame } from './useDartsGame';

describe('players of a new darts game', () => {
  const language = i18n.language;
  afterEach(() => {
    i18n.language = language;
    i18n.resolvedLanguage = language;
    vi.unstubAllGlobals();
  });

  it('are named in the language of the app', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    i18n.language = 'de';
    i18n.resolvedLanguage = 'de';
    let names: string[] = [];
    const Probe = () => {
      names = useDartsGame().players.map((p) => p.name);
      return null;
    };
    const root = createRoot(document.createElement('div'));
    act(() => root.render(<Probe />));
    act(() => root.unmount());
    expect(names).toEqual(['Spieler 1', 'Spieler 2']);
  });
});
