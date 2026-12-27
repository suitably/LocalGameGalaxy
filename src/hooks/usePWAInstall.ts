import { useState, useEffect, useCallback, useSyncExternalStore } from 'react';
import { dropInstallPrompt, getInstallPrompt, subscribeInstallPrompt } from '../lib/installPrompt';
import { createLogger } from '../lib/logger';

const log = createLogger('PWA');

export interface PWAInstallState {
  isStandalone: boolean;
  isInstallable: boolean;
  isIOS: boolean;
  isInstalled: boolean;
  installApp: () => Promise<boolean>;
  showIOSGuide: boolean;
  setShowIOSGuide: (show: boolean) => void;
}

export const usePWAInstall = (): PWAInstallState => {
  const deferredPrompt = useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
      document.referrer.includes('android-app://')
    );
  });
  const [isInstalled, setIsInstalled] = useState<boolean>(isStandalone);
  const [showIOSGuide, setShowIOSGuide] = useState<boolean>(false);

  const isIOS =
    typeof window !== 'undefined' &&
    /iphone|ipad|ipod/i.test(window.navigator.userAgent) &&
    !(window as unknown as { MSStream?: boolean }).MSStream;

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Track display mode changes
    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      setIsStandalone(e.matches);
      if (e.matches) {
        setIsInstalled(true);
      }
    };

    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', handleDisplayModeChange);
    } else {
      mediaQuery.addListener(handleDisplayModeChange);
    }

    // Listen for successful installation
    const handleAppInstalled = () => {
      setIsInstalled(true);
      log.debug('PWA was installed successfully.');
    };

    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      if (mediaQuery.removeEventListener) {
        mediaQuery.removeEventListener('change', handleDisplayModeChange);
      } else {
        mediaQuery.removeListener(handleDisplayModeChange);
      }
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const installApp = useCallback(async (): Promise<boolean> => {
    if (isIOS) {
      setShowIOSGuide(true);
      return false;
    }

    if (!deferredPrompt) {
      return false;
    }

    try {
      await deferredPrompt.prompt();
      const choiceResult = await deferredPrompt.userChoice;
      if (choiceResult.outcome === 'accepted') {
        setIsInstalled(true);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Error during PWA installation:', err);
      return false;
    } finally {
      dropInstallPrompt(deferredPrompt);
    }
  }, [deferredPrompt, isIOS]);

  return {
    isStandalone,
    isInstallable: !!deferredPrompt || (isIOS && !isStandalone),
    isIOS,
    isInstalled,
    installApp,
    showIOSGuide,
    setShowIOSGuide,
  };
};
