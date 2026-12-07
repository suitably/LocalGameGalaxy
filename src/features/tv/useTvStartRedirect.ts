/**
 * On an Android TV the app starts on the "Use as screen" page (`TV_START_PATH`) instead of the
 * hub: the TV is a screen for the phones, not a host (#917). Only at the app start: "Open the
 * game hub" and the header's home arrow must still reach `/` later. Back on the hub then returns
 * to the start page instead of closing the app.
 */
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { registerBackHandler } from '../../lib/backButton';
import { isTvDevice } from '../../lib/tvDevice';

export const TV_START_PATH = '/tv';

export function useTvStartRedirect() {
  // `navigate` changes with every pathname, so the effect below must not depend on it
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  useEffect(() => {
    let cancelled = false;
    let unregister: (() => void) | undefined;
    const toStartPage = () => navigateRef.current(TV_START_PATH, { replace: true });
    void isTvDevice().then((tv) => {
      if (!tv || cancelled) return;
      unregister = registerBackHandler(() => {
        if (window.location.pathname !== '/') return false;
        void toStartPage();
        return true;
      });
      if (window.location.pathname === '/') void toStartPage();
    });
    return () => {
      cancelled = true;
      unregister?.();
    };
  }, []);
}
