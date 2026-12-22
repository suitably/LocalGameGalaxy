import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SecretRevealCard } from './SecretRevealCard';

describe('SecretRevealCard', () => {
  it('keeps the secret and the confirm button out of the closed card', () => {
    const html = renderToStaticMarkup(
      <SecretRevealCard
        title="Pass to Ann"
        hiddenHint="Do not show anyone"
        hiddenIcon={<i id="icon" />}
        revealLabel="Show"
        confirmLabel="Got it"
        onDone={() => {}}
      >
        lighthouse
      </SecretRevealCard>,
    );
    expect(html).toContain('Pass to Ann');
    expect(html).toContain('Do not show anyone');
    expect(html).toContain('id="icon"');
    expect(html).toContain('Show');
    expect(html).not.toContain('lighthouse');
    expect(html).not.toContain('Got it');
  });
});
