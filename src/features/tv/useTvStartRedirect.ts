/**
 * On an Android TV the app starts on the "Use as screen" page (`TV_START_PATH`) instead of the
 * hub: the TV is a screen for the phones, not a host (#917).
 */
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { isTvDevice } from '../../lib/tvDevice';

export const TV_START_PATH = '/tv';

export function useTvStartRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    let cancelled = false;
    void isTvDevice().then((tv) => {
      if (tv && !cancelled && window.location.pathname === '/') {
        navigate(TV_START_PATH, { replace: true });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [navigate]);
}
