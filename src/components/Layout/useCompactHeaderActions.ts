import { useCallback, useEffect, useRef, useState } from 'react';

const FULL_ITEMS = 2;

const textOverflows = (node: HTMLElement): boolean => {
  if (node.clientWidth === 0) return false;
  if (node.scrollWidth > node.clientWidth) return true;
  const range = document.createRange();
  range.selectNodeContents(node);
  return range.getBoundingClientRect().width > node.getBoundingClientRect().width + 0.5;
};

const isTruncated = (el: HTMLElement): boolean =>
  [el, ...Array.from(el.querySelectorAll<HTMLElement>('*'))].some(textOverflows);

/**
 * On phones: returns how many always-visible game actions the header may show (2, then 1, then
 * 0) so the title is not truncated. Attach `titleRef` to the title element and `toolbarRef` to
 * the toolbar. The cap only shrinks while the title is truncated; it resets when the toolbar
 * width or the title text changes, so it cannot flip-flop.
 */
export const useCompactHeaderActions = (enabled: boolean) => {
  const [maxItems, setMaxItems] = useState(FULL_ITEMS);
  const [titleEl, setTitleEl] = useState<HTMLElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useCallback((el: HTMLElement | null) => setTitleEl(el), []);

  useEffect(() => {
    const toolbar = toolbarRef.current;
    if (!enabled || !toolbar || typeof ResizeObserver === 'undefined') return undefined;
    let lastWidth = toolbar.clientWidth;
    const observer = new ResizeObserver(() => {
      if (toolbar.clientWidth !== lastWidth) {
        lastWidth = toolbar.clientWidth;
        setMaxItems(FULL_ITEMS);
      }
    });
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !titleEl || typeof ResizeObserver === 'undefined') return undefined;
    const check = () => {
      if (isTruncated(titleEl)) setMaxItems((n) => Math.max(0, n - 1));
    };
    const frame = requestAnimationFrame(check);
    const resize = new ResizeObserver(check);
    resize.observe(titleEl);
    const mutation = new MutationObserver(() => setMaxItems(FULL_ITEMS));
    mutation.observe(titleEl, { childList: true, characterData: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
    };
  }, [enabled, titleEl, maxItems]);

  return { maxPhoneItems: enabled ? maxItems : undefined, titleRef, toolbarRef };
};
