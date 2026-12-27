/**
 * The path of a scanned host QR code to open here, or `null` when the text is no link. A server
 * setup in it stays in the path: `ServerSetupPrompt` reads it there and asks, as for any link.
 */
export function scannedLinkPath(rawText: string): string | null {
  try {
    const url = new URL(rawText);
    return url.pathname + url.search + url.hash;
  } catch {
    console.error('[QRScanner] Invalid URL scanned');
    return null;
  }
}
