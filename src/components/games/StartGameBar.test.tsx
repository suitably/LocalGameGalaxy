import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StartGameBar } from './StartGameBar';

describe('StartGameBar', () => {
  it('renders label and hint', () => {
    const html = renderToStaticMarkup(
      <StartGameBar label="Start" hint="At least 2 players" onClick={() => {}} />,
    );
    expect(html).toContain('Start');
    expect(html).toContain('At least 2 players');
  });

  it('disables the button', () => {
    const html = renderToStaticMarkup(<StartGameBar label="Start" disabled onClick={() => {}} />);
    expect(html).toContain('disabled');
  });

  it('shows the play icon by default and a custom icon when given', () => {
    expect(renderToStaticMarkup(<StartGameBar label="Go" onClick={() => {}} />)).toContain(
      'data-testid="PlayArrowRoundedIcon"',
    );
    expect(
      renderToStaticMarkup(<StartGameBar label="Go" icon={<i id="x" />} onClick={() => {}} />),
    ).toContain('id="x"');
  });
});
