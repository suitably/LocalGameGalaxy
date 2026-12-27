/**
 * Back in a browser and the installed web app does what it does in the Android app [ID: HOOK-WEB-BACK]
 */
import { useEffect, useRef, type RefObject } from 'react';
import { Capacitor } from '@capacitor/core';
import { useLocation } from 'react-router-dom';
import { installWebBack, type WebBack } from '../../lib/webBack';

export function useWebBack(
  homeActionPresent: boolean,
  homeActionPresentRef: RefObject<boolean>,
  headerArrowRef: RefObject<() => void>,
): void {
  const location = useLocation();
  const webBack = useRef<WebBack | null>(null);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return; // has its own `backButton` listener
    const installed = installWebBack({
      homeActionPresent: () => homeActionPresentRef.current,
      runHeaderArrow: () => headerArrowRef.current(),
    });
    webBack.current = installed;
    return () => installed.dispose();
  }, [homeActionPresentRef, headerArrowRef]);

  useEffect(() => webBack.current?.sync(), [location, homeActionPresent]);
}
