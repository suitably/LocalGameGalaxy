import { useState, useCallback } from 'react';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { notifyServerConnectionChanged } from '../../../lib/companion/companionSettingsEvents';
import {
  hasStoredServer,
  setHelperActive,
  setHelperToken,
  setHelperUrl,
} from '../../../lib/companion/companionSettings';
import { newSetupToken, readSetupToken } from './setupToken';
import { useConnectionReplaceGuard } from './useConnectionReplaceGuard';

export type DetectedOS = 'win' | 'mac' | 'linux';
/** `unpaired`: a server answers, but not to this browser's token, so connecting would not work. */
export type ScanStatus = 'idle' | 'checking' | 'found' | 'unpaired' | 'not_found' | 'connected';

function detectOS(): DetectedOS {
  if (typeof navigator === 'undefined') return 'linux';
  const ua = navigator.userAgent;
  if (ua.includes('Win')) return 'win';
  if (ua.includes('Mac')) return 'mac';
  return 'linux';
}

interface LocalServer {
  url: string;
  /** `null` until a server was found. */
  songCount: number | null;
  /** False when the server rejected this browser's token (401). */
  authorized: boolean;
}

/** First local companion server that answers (401 counts: it runs, the token is wrong). */
async function probeLocalhost(token: string): Promise<LocalServer> {
  const candidateUrls = ['http://localhost:3000', 'http://127.0.0.1:3000'];

  for (const candidate of candidateUrls) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const res = await fetch(`${candidate}/api/status`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok || res.status === 401) {
        let count = 0;
        if (res.ok) {
          try {
            const data = await res.json();
            count = data.count || 0;
          } catch {
            // JSON parse fallback
          }
        }
        return { url: candidate, songCount: count, authorized: res.ok };
      }
    } catch {
      // Try next candidate
    }
  }

  throw new Error('No local server found');
}

export function useServerAutoDetect() {
  const [os] = useState<DetectedOS>(detectOS);
  const [token, setToken] = useState<string>(readSetupToken);
  const replace = useConnectionReplaceGuard();

  // "connected" from autoConnect lasts until the next scan; the scan itself is derived (#846).
  const [connected, setConnected] = useState(false);
  const probe = useCallback(() => probeLocalhost(token), [token]);
  const scan = useAsyncResource<LocalServer>(probe, {
    url: 'http://localhost:3000',
    songCount: null,
    authorized: true,
  });
  const { reload } = scan;
  const { url: detectedUrl, songCount } = scan.data;
  const scanStatus: ScanStatus = connected
    ? 'connected'
    : scan.loading
      ? 'checking'
      : scan.error
        ? 'not_found'
        : scan.data.authorized
          ? 'found'
          : 'unpaired';

  const checkLocalhost = useCallback(() => {
    setConnected(false);
    return reload();
  }, [reload]);

  /** A new token is a new probe: the scan runs again. */
  const regenerateToken = useCallback(() => {
    setConnected(false);
    setToken(newSetupToken());
  }, []);

  const autoConnect = useCallback(() => {
    const urlToUse = detectedUrl || 'http://localhost:3000';
    setHelperUrl(urlToUse);
    setHelperToken(token);
    setHelperActive(true);

    setConnected(true);
    notifyServerConnectionChanged();
  }, [detectedUrl, token]);

  const { guard } = replace;
  const downloadConfigFile = useCallback(() => {
    const configData = {
      port: 3000,
      token: token,
      directories: ['./music'],
      allowedOrigins: ['*'],
    };
    const blob = new Blob([JSON.stringify(configData, null, 2)], { type: 'application/json' });
    const downloadUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = 'config.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(downloadUrl);

    // With this file the server knows the token, so the app connects to it: at once on a device
    // without a server, after asking when a working one would be replaced
    const next = { url: 'http://localhost:3000', token };
    const apply = () => {
      setHelperToken(next.token);
      setHelperUrl(next.url);
      setHelperActive(true);
      notifyServerConnectionChanged();
    };
    if (hasStoredServer()) void guard(next, apply);
    else apply();
  }, [token, guard]);

  return {
    os,
    token,
    regenerateToken,
    scanStatus,
    detectedUrl,
    songCount,
    checkLocalhost,
    autoConnect,
    downloadConfigFile,
    replace,
  };
}
