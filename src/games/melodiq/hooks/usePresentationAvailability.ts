import { useEffect, useState } from 'react';
import { canTryPresentation, currentScreenPlatform } from '../../../lib/secondScreen';
import { createLogger } from '../../../lib/logger';
import { TV_SCREEN_PATH } from '../logic/tvScreen';

const log = createLogger('TVMode');

/** Whether a cast display for the Melodiq TV page is available (Presentation API). */
export function usePresentationAvailability(): boolean {
  const [isPresentationAvailable, setIsPresentationAvailable] = useState(false);
  useEffect(() => {
    if (window.PresentationRequest && canTryPresentation(currentScreenPlatform())) {
      const request = new window.PresentationRequest([TV_SCREEN_PATH]);
      request
        .getAvailability()
        .then((availability) => {
          setIsPresentationAvailable(availability.value);
          availability.onchange = () => {
            setIsPresentationAvailable(availability.value);
          };
        })
        .catch((e) =>
          log.debug('Presentation availability check failed (not secure context?):', e),
        );
    }
  }, []);
  return isPresentationAvailable;
}
