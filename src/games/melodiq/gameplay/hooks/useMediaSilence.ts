import { useEffect } from 'react';
import { watchMediaSilence } from '../../../../lib/companion/mediaSilence';

/** Calls `onSilent` when the element with this source waits for a server that went silent (#2307). */
export function useMediaSilence(
  ref: React.RefObject<HTMLMediaElement | null>,
  src: string | undefined,
  onSilent: () => void,
) {
  useEffect(() => {
    const el = ref.current;
    return el && src ? watchMediaSilence(el, onSilent) : undefined;
  }, [ref, src, onSilent]);
}
