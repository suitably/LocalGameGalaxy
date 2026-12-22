// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { PhoneHostOffer } from './PhoneHostOffer';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock('../../../modules/party', () => ({ useHostSeat: () => 'self' }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key.split('.').pop() }),
}));

const click = (label: string) =>
  act(() => {
    [...document.querySelectorAll('button')].find((b) => b.textContent === label)?.click();
  });

describe('PhoneHostOffer', () => {
  it('stays reachable after "Not now"', () => {
    const root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/games/melodiq?role=client&party=ABCD']}>
          <PhoneHostOffer />
        </MemoryRouter>,
      ),
    );
    click('later');
    const alert = document.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('open');
    act(() => root.unmount());
  });
});
