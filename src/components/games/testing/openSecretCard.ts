/**
 * Test helper: taps a secret card open and returns its markup without the texts
 * [ID: TEST-OPEN-SECRET-CARD]
 *
 * Emotion derives the class names from the styles, so two cards with equal markup have the same
 * colours, sizes and layout; only the words tell the secrets apart. Needs `happy-dom`.
 */
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';

export function openSecretCard(card: ReactElement): { text: string; look: string } {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(card));
  act(() => host.querySelector('button')!.click());
  const text = host.textContent ?? '';
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) walker.currentNode.nodeValue = '';
  const look = host.innerHTML;
  act(() => root.unmount());
  return { text, look };
}
