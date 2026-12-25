import { readHelperSetupParams, storeHelperSetup } from '../hooks/helperSetupUrl';
import { notifyServerConnectionChanged } from '../../../lib/companion/companionSettingsEvents';

/**
 * A scanned host QR code: stores the helper setup it carries and returns the path to open here,
 * or `null` when the text is no link.
 */
export function applyScannedLink(rawText: string): string | null {
  try {
    const url = new URL(rawText);
    const setup = readHelperSetupParams(url.search);
    if (setup) {
      storeHelperSetup(setup);
      notifyServerConnectionChanged();
    }
    return url.pathname + url.search + url.hash;
  } catch {
    console.error('[QRScanner] Invalid URL scanned');
    return null;
  }
}
