import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { parseSettingsLocation } from '../../settingsRoutes';
import {
  applyPairing,
  describeDevice,
  PAIRING_PARAMS,
  parsePairingParams,
  planPairing,
  redeemPairingCode,
  type PairingRequest,
  type PairingResult,
} from '../../../../lib/companion/serverPairing';
import { getHelperToken, getHelperUrl } from '../../../../lib/companion/companionSettings';

export type PairingPhase =
  { phase: 'ready' } | { phase: 'pairing' } | { phase: 'done'; result: PairingResult };

/**
 * The pairing request of a settings URL, or null. `parseSettingsLocation` names the link's values
 * `serverUrl`/`code`, the link itself `pair`/`code`; they are passed on under the link's names.
 */
export function pairingRequestFromLocation(
  pathname: string,
  search: string,
): PairingRequest | null {
  const { pairing } = parseSettingsLocation(pathname, search);
  return pairing
    ? parsePairingParams(new URLSearchParams({ pair: pairing.serverUrl, code: pairing.code }))
    : null;
}

/**
 * Pairing link state for Settings → Server: redeem the one-time code and clean the URL. A server
 * on this device pairs at once, a device that is already paired goes straight to the hub, and
 * only a server elsewhere waits for the user's confirmation.
 */
export function useServerPairing() {
  const [, setSearchParams] = useSearchParams();
  const { pathname, search } = useLocation();
  const [request, setRequest] = useState<PairingRequest | null>(() =>
    pairingRequestFromLocation(pathname, search),
  );
  const [state, setState] = useState<PairingPhase>({ phase: 'ready' });

  const clearParams = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        PAIRING_PARAMS.forEach((key) => next.delete(key));
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  const pair = useCallback(async () => {
    if (!request) return;
    setState({ phase: 'pairing' });
    const result = await redeemPairingCode(request, describeDevice(navigator.userAgent));
    if (result.status === 'paired') {
      applyPairing(request.serverUrl, result.token);
      // The code is spent; keep it out of history and bookmarks.
      clearParams();
    }
    setState({ phase: 'done', result });
  }, [request, clearParams]);

  const dismiss = useCallback(() => {
    clearParams();
    setRequest(null);
  }, [clearParams]);

  const navigate = useNavigate();
  const planned = useRef(false);
  useEffect(() => {
    if (!request || planned.current) return;
    planned.current = true;
    void planPairing(request, { url: getHelperUrl(), token: getHelperToken() }).then((plan) => {
      if (plan === 'already_paired') {
        applyPairing(request.serverUrl, getHelperToken());
        navigate('/', { replace: true });
      } else if (plan === 'auto') {
        void pair();
      }
    });
  }, [request, pair, navigate]);

  return { request, state, pair, dismiss };
}
