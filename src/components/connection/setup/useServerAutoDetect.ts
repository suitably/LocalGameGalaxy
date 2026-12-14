import { useState, useCallback } from 'react';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { storage } from '../../../lib/storage';
import { notifyCompanionSettingsChanged } from '../../../lib/companion/companionSettingsEvents';

export type DetectedOS = 'win' | 'mac' | 'linux';
/** `unpaired`: a server answers, but not to this browser's token, so connecting would not work. */
export type ScanStatus = 'idle' | 'checking' | 'found' | 'unpaired' | 'not_found' | 'connected';

function generateSecureToken(): string {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    const array = new Uint8Array(16);
    window.crypto.getRandomValues(array);
    return Array.from(array, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(36).substring(2) + Math.random().toString(36).substring(2);
}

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
  const [token, setToken] = useState<string>(() => {
    const existing = storage.getHelperToken();
    if (existing && existing.length >= 8) {
      return existing;
    }
    const fresh = generateSecureToken();
    storage.setHelperToken(fresh);
    return fresh;
  });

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
    const fresh = generateSecureToken();
    setConnected(false);
    setToken(fresh);
    storage.setHelperToken(fresh);
    window.dispatchEvent(new Event('server_connection_updated'));
  }, []);

  const autoConnect = useCallback(() => {
    const urlToUse = detectedUrl || 'http://localhost:3000';
    storage.setHelperUrl(urlToUse);
    storage.setHelperToken(token);
    storage.setHelperActive(true);

    setConnected(true);
    window.dispatchEvent(new Event('server_connection_updated'));
    notifyCompanionSettingsChanged();
  }, [detectedUrl, token]);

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

    // Also save to current storage
    storage.setHelperToken(token);
    storage.setHelperUrl('http://localhost:3000');
    storage.setHelperActive(true);
    window.dispatchEvent(new Event('server_connection_updated'));
  }, [token]);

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
  };
}
