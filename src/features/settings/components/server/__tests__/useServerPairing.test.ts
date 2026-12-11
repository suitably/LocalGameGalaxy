import { describe, expect, it } from 'vitest';
import { pairingRequestFromLocation } from '../useServerPairing';

describe('pairingRequestFromLocation', () => {
  it('reads the link the server prints', () => {
    expect(
      pairingRequestFromLocation(
        '/settings/connectivity',
        '?pair=http%3A%2F%2Flocalhost%3A3000&code=abc',
      ),
    ).toEqual({ serverUrl: 'http://localhost:3000', code: 'abc' });
  });

  it('reads the older link form with tab=server', () => {
    expect(
      pairingRequestFromLocation(
        '/settings',
        '?tab=server&pair=http%3A%2F%2F10.0.0.5%3A3000&code=x',
      ),
    ).toEqual({ serverUrl: 'http://10.0.0.5:3000', code: 'x' });
  });

  it('is null without a complete or valid link', () => {
    expect(pairingRequestFromLocation('/settings/connectivity', '')).toBeNull();
    expect(
      pairingRequestFromLocation('/settings/connectivity', '?pair=ftp%3A%2F%2Fx&code=a'),
    ).toBeNull();
    expect(pairingRequestFromLocation('/settings/connectivity', '?code=a')).toBeNull();
  });
});
