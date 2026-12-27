import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Die3D } from './Die3D';

const tag = (html: string) => html.match(/<div class="MuiPaper[^>]*>/)![0];

describe('Die3D for screen readers (#1660)', () => {
  it('a clickable die is a button with a name and its toggle state', () => {
    const die = (pressed: boolean) =>
      tag(
        renderToStaticMarkup(
          <Die3D value={5} label="Die 2: 5" pressed={pressed} onClick={() => {}} />,
        ),
      );
    expect(die(true)).toContain('role="button"');
    expect(die(true)).toContain('aria-label="Die 2: 5"');
    expect(die(true)).toContain('aria-pressed="true"');
    expect(die(false)).toContain('aria-pressed="false"');
  });

  it('a die that is only shown is an image with the same name', () => {
    const die = tag(
      renderToStaticMarkup(
        <Die3D value={5} label="Die 2: 5" pressed onClick={() => {}} disabled />,
      ),
    );
    expect(die).toContain('role="img"');
    expect(die).toContain('aria-label="Die 2: 5"');
    expect(die).not.toContain('aria-pressed');
  });
});
