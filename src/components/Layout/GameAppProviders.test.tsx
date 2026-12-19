import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GameAppProviders } from './GameAppProviders';

const tag =
  (name: string): React.FC<{ children: React.ReactNode }> =>
  ({ children }) => <section data-p={name}>{children}</section>;

describe('GameAppProviders', () => {
  it('returns the children unchanged without providers', () => {
    const html = renderToStaticMarkup(
      <GameAppProviders games={[{}, {}]}>
        <b>x</b>
      </GameAppProviders>,
    );
    expect(html).toBe('<b>x</b>');
  });

  it('nests providers in catalogue order, first outermost', () => {
    const html = renderToStaticMarkup(
      <GameAppProviders games={[{ appProvider: tag('a') }, {}, { appProvider: tag('b') }]}>
        <b>x</b>
      </GameAppProviders>,
    );
    expect(html).toBe('<section data-p="a"><section data-p="b"><b>x</b></section></section>');
  });
});
