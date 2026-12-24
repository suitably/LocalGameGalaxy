// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openSecretCard } from '../../../components/games/testing/openSecretCard';
import type { Role } from '../logic/types';
import { RevealView } from './RevealView';

const open = (role: Role) =>
  openSecretCard(
    <RevealView player={{ id: 'a', name: 'Ann', role }} word="lighthouse" onDone={() => {}} />,
  );

describe('Whisperword role card', () => {
  beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
  afterEach(() => vi.unstubAllGlobals());

  it.each(['forger', 'confidant'] as const)('looks the same for the %s and a reader', (role) => {
    expect(open(role).look).toBe(open('reader').look);
  });

  it('does not show a reader the word line of the others', () => {
    expect(open('forger').text).toContain('reveal.word_is');
    expect(open('reader').text).not.toContain('reveal.word_is');
  });
});
