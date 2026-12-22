import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SeatBadges } from './SeatBadges';
import type { ScriptView } from '../logic/scriptTypes';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, o?: { name?: string }) => `${key} ${o?.name ?? ''}`,
  }),
}));

const seat = { cards: 3, chips: [] };
const view = { seats: [seat, seat], active: [0], slotTargets: [] } as unknown as ScriptView;
const render = (helperNames?: (string | undefined)[]) =>
  renderToStaticMarkup(
    <SeatBadges
      view={view}
      names={['Ann', 'Bob']}
      helperNames={helperNames}
      viewer={null}
      text={() => ''}
    />,
  );

describe('SeatBadges help chip', () => {
  it('names the helper on the helped seat only', () => {
    const html = render([undefined, 'Cleo']);
    expect(html.match(/help\.helpedBy/g)).toHaveLength(1);
    expect(html.indexOf('helpedBy Cleo')).toBeGreaterThan(html.indexOf('Bob'));
  });

  it('shows nothing without help', () => {
    expect(render()).not.toContain('helpedBy');
  });
});
