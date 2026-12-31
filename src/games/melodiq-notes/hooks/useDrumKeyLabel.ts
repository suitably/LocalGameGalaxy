/**
 * The names of the computer keys that play the drums [ID: GAME-MELODIQ-NOTES-DRUM-KEY-LABEL]
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { drumKeyLabel, type KeyboardLayout } from '../stage/logic/drumKeyLabels';

/** The Keyboard Map API: only Chromium has it, and TypeScript's DOM types do not. */
interface KeyboardMapNavigator {
  keyboard?: { getLayoutMap?: () => Promise<KeyboardLayout> };
}

/** The label of a drum key by its `KeyboardEvent.code`, for the pads and the help line alike. */
export function useDrumKeyLabel(): (code: string) => string {
  const { i18n } = useTranslation();
  const [layout, setLayout] = useState<KeyboardLayout | null>(null);
  useEffect(() => {
    let gone = false;
    (navigator as KeyboardMapNavigator).keyboard?.getLayoutMap?.().then(
      (map) => {
        if (!gone) setLayout(map);
      },
      () => {}, // refused, e.g. in a frame: the app language decides
    );
    return () => {
      gone = true;
    };
  }, []);
  return useCallback((code) => drumKeyLabel(code, i18n.language, layout), [i18n.language, layout]);
}
