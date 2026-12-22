import { storage, STORAGE_PREFIXES } from '../../lib/storage';

/**
 * Applies helper configuration from a scanned URL to storage and returns the target client path.
 */
export function applyScannedHelperConfig(
  rawText: string,
  gameId: string,
  helperStorageKey?: string,
  helperTokenKey?: string,
): string | null {
  try {
    const scannedUrl = new URL(rawText);
    const scannedParams = scannedUrl.searchParams;

    // Apply helper config from scanned URL directly to storage
    const urlHelper = scannedParams.get('helperUrl');
    const urlToken = scannedParams.get('token') || scannedParams.get('apiKey');

    if (urlHelper && helperStorageKey) {
      storage.set(helperStorageKey, urlHelper);
      storage.set(`${gameId}${STORAGE_PREFIXES.ENABLE_HELPER}`, 'true');
    }
    if (urlToken && helperTokenKey) {
      storage.set(helperTokenKey, urlToken);
    }

    // Tell listeners to reload with the new config
    if (urlHelper || urlToken) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(`${gameId}_settings_updated`));
      }
    }

    return scannedUrl.pathname + scannedUrl.search + scannedUrl.hash;
  } catch {
    console.error('[QRScanner] Invalid URL scanned:', rawText);
    return null;
  }
}
