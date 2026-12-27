/**
 * The browser's offer to install the app [ID: LIB-INSTALL-PROMPT]
 * `beforeinstallprompt` fires once, soon after the page loaded. It is kept here so that a screen
 * opened later (Settings → About) can still use it, and so that all install buttons share one offer.
 */

// Interface for BeforeInstallPromptEvent according to W3C Web App Manifest spec
interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

let offer: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function setOffer(next: BeforeInstallPromptEvent | null): void {
  offer = next;
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    // Prevent browser mini-infobar from appearing on mobile
    e.preventDefault();
    setOffer(e as BeforeInstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => setOffer(null));
}

export const getInstallPrompt = (): BeforeInstallPromptEvent | null => offer;

export function subscribeInstallPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** An offer works once. Drops `used`, unless the browser has already made a new one. */
export function dropInstallPrompt(used: BeforeInstallPromptEvent): void {
  if (offer === used) setOffer(null);
}
