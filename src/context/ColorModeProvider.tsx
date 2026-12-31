import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ThemeProvider, useColorScheme, useTheme } from '@mui/material/styles';
import { appTheme } from '../lib/theme';
import {
  loadColorModePreference,
  saveColorModePreference,
  type ColorModePreference,
} from '../lib/colorMode';
import { ColorModeContext } from './colorModeContext';

/** Pushes our setting into MUI and keeps the boot colours (`theme-color`, `index.css`) on the scheme. */
function ColorModeSync({ preference }: { preference: ColorModePreference }) {
  const { mode, setMode } = useColorScheme();
  const { palette } = useTheme();
  const canvas = palette.background.default;
  const [printing, setPrinting] = useState(false);
  const wanted = printing ? 'light' : preference;

  useEffect(() => {
    if (mode !== wanted) setMode(wanted);
  }, [mode, wanted, setMode]);

  // Paper is white: print in the light colours. The browser takes its picture of the page right
  // after `beforeprint`, so the change must be on the page when the listener returns.
  useEffect(() => {
    const print = (on: boolean) => () =>
      flushSync(() => {
        setPrinting(on);
        setMode(on ? 'light' : preference);
      });
    const start = print(true);
    const end = print(false);
    window.addEventListener('beforeprint', start);
    window.addEventListener('afterprint', end);
    return () => {
      window.removeEventListener('beforeprint', start);
      window.removeEventListener('afterprint', end);
    };
  }, [preference, setMode]);

  useEffect(() => {
    document.documentElement.dataset.colorMode = palette.mode;
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((meta) => meta.setAttribute('content', canvas));
  }, [canvas, palette.mode]);

  return null;
}

/**
 * App theme provider with dark and light colour schemes (DESIGN.md §9). The mode comes from
 * our own setting (`STORAGE_KEYS.COLOR_MODE`); MUI's `mui-mode` storage is disabled.
 * TV views override it with `TvThemeProvider` (always dark).
 */
export function ColorModeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ColorModePreference>(loadColorModePreference);

  const setPreference = useCallback((next: ColorModePreference) => {
    saveColorModePreference(next);
    setPreferenceState(next);
  }, []);

  const value = useMemo(() => ({ preference, setPreference }), [preference, setPreference]);

  return (
    <ColorModeContext.Provider value={value}>
      <ThemeProvider
        theme={appTheme}
        storageManager={null}
        defaultMode={preference}
        disableTransitionOnChange
      >
        <ColorModeSync preference={preference} />
        {children}
      </ThemeProvider>
    </ColorModeContext.Provider>
  );
}
