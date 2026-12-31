/**
 * How this device is notified, for every control that shows or changes it [ID: PUSH-CHANNEL-HOOK]
 *
 * The stored method and the browser's permission are read here only, so two controls on one page
 * never show different answers. Change the method through `choose` / `enableDevice`: a direct
 * `setNotificationMethod` tells nobody.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { localNotificationPresenter } from '../../lib/notifications';
import { ensureSiteWebPush, needsHomeScreenInstall } from '../../lib/push/siteWebPush';
import {
  choiceForMethod,
  getDeviceChannelStatus,
  methodForChoice,
  type NotificationChoice,
  type NotificationPermissionState,
} from '../../lib/push/notificationChannels';
import { getNotificationMethod, setNotificationMethod } from '../../lib/push/pushSettings';

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Back from the browser's site settings, where notifications may have been allowed.
  document.addEventListener('visibilitychange', listener);
  return () => {
    listeners.delete(listener);
    document.removeEventListener('visibilitychange', listener);
  };
}

const getPermission = () =>
  localNotificationPresenter.getPermission() as NotificationPermissionState;

function choose(choice: NotificationChoice): void {
  setNotificationMethod(methodForChoice(choice, getNotificationMethod()));
  changed();
}

export function useNotificationChannel() {
  const method = useSyncExternalStore(subscribe, getNotificationMethod);
  const permission = useSyncExternalStore(subscribe, getPermission);
  const [installFirst] = useState(needsHomeScreenInstall);
  const status = getDeviceChannelStatus(permission, installFirst);

  // Allowed earlier: make sure this device is also subscribed with the site's push sender.
  useEffect(() => {
    if (permission === 'granted') ensureSiteWebPush().catch(() => {});
  }, [permission]);

  /**
   * Asks the browser and stores the choice only when it agrees; resolves to whether it did. Call
   * it straight from the tap: the system prompt needs the user gesture.
   */
  const enableDevice = useCallback(async (choice: 'device' | 'both'): Promise<boolean> => {
    const granted = (await localNotificationPresenter.requestPermission()) === 'granted';
    if (granted) choose(choice);
    else changed();
    return granted;
  }, []);

  return { status, chosen: choiceForMethod(method, status), choose, enableDevice };
}
