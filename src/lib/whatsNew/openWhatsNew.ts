/** Opens the What's New sheet (`WhatsNewSheet`, mounted in `MainLayout`) over the current page. */
export const WHATS_NEW_OPEN_EVENT = 'whats-new:open';

export const openWhatsNew = (): void => {
  window.dispatchEvent(new Event(WHATS_NEW_OPEN_EVENT));
};
