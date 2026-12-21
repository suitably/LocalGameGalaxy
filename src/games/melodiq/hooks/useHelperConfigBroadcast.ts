import { useEffect, useState } from 'react';
import type { WebRTCMicManager } from '../audio/WebRTCMicManager';
import { onCompanionSettingsChanged } from '../../../lib/companion/companionSettingsEvents';
import { getHelperToken, getHelperUrl } from '../../../lib/companion/companionSettings';

interface HelperConfig {
  url: string;
  token: string | null;
}

const readHelperConfig = (): HelperConfig => ({
  url: getHelperUrl(),
  token: getHelperToken() || null,
});

/**
 * Host: tells connected phones about a changed helper URL or token. A phone that joins later asks
 * for it itself (`helper_config.get`, answered per peer by `PhoneQueueBridge`), so this only
 * fires when the value changes, not on every song or roster change.
 */
export function useHelperConfigBroadcast(manager: WebRTCMicManager | null, isClient: boolean) {
  const [config, setConfig] = useState(readHelperConfig);

  useEffect(() => {
    const refresh = () => {
      const next = readHelperConfig();
      setConfig((prev) => (prev.url === next.url && prev.token === next.token ? prev : next));
    };
    return onCompanionSettingsChanged(refresh);
  }, []);

  useEffect(() => {
    if (isClient || !manager || !config.url) return;
    manager.broadcast({ type: 'helper_config', url: config.url, token: config.token });
  }, [isClient, manager, config]);
}
