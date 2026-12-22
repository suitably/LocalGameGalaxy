// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { useIsPhoneClient } from './useIsPhoneClient';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('useIsPhoneClient', () => {
  it('follows the route from the phone page to the host page without a reload (#1241)', () => {
    const seen = {} as { phone: boolean; navigate: NavigateFunction };
    function Page() {
      seen.phone = useIsPhoneClient();
      seen.navigate = useNavigate();
      return null;
    }
    const root = createRoot(document.createElement('div'));
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/games/melodiq?role=client&party=ABCD']}>
          <Page />
        </MemoryRouter>,
      ),
    );
    expect(seen.phone).toBe(true);
    act(() => void seen.navigate('/games/melodiq?room=ABCD'));
    expect(seen.phone).toBe(false);
    act(() => root.unmount());
  });
});
