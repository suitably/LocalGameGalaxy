import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Box, Button, CircularProgress, Typography } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import nexumiaBanner from '../../assets/nexumia-banner.svg';
import nexumiaBannerInk from '../../assets/nexumia-banner-ink.svg';
import { hasTexts, loadTexts, startLanguage } from '../../lib/i18n';
import { motion } from '../../lib/themeTokens';

/** Built in, because the file that holds every other text is the one that is missing. */
const FAILED = {
  en: {
    message: 'Nexumia could not be loaded. Check your internet connection.',
    retry: 'Try again',
  },
  de: {
    message: 'Nexumia konnte nicht geladen werden. Prüfe deine Internetverbindung.',
    retry: 'Erneut versuchen',
  },
};
const LANGUAGES = startLanguage === 'de' ? (['de', 'en'] as const) : (['en', 'de'] as const);

/** A start that is quicker than this shows the plain background, not a mark that flashes up. */
const MARK_DELAY_MS = 400;

/**
 * Draws the app only once its texts are here, so nobody sees raw keys (#2206). Uses no `t()` itself,
 * and neither may anything that wraps it.
 */
export function TextsGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'loading' | 'failed' | 'ready'>(() =>
    hasTexts() ? 'ready' : 'loading',
  );
  const isLight = useTheme().palette.mode === 'light';

  const load = useCallback(
    () => loadTexts().then((loaded) => setState(loaded ? 'ready' : 'failed')),
    [],
  );
  const retry = useCallback(() => {
    setState('loading');
    void load();
  }, [load]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (state !== 'failed') return;
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [state, retry]);

  if (state === 'ready') return children;

  return (
    <Box
      sx={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3,
        px: 3,
        textAlign: 'center',
        '@keyframes markIn': { from: { opacity: 0 }, to: { opacity: 1 } },
        animation:
          state === 'loading'
            ? `markIn ${motion.duration.standard}ms ${motion.easing.standard} ${MARK_DELAY_MS}ms backwards`
            : undefined,
      }}
    >
      <Box
        component="img"
        src={isLight ? nexumiaBannerInk : nexumiaBanner}
        alt="Nexumia"
        sx={{ width: '100%', maxWidth: 260, height: 'auto' }}
      />
      {state === 'loading' ? (
        <CircularProgress aria-hidden />
      ) : (
        <>
          <Box role="alert" sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            {LANGUAGES.map((lang, index) => (
              <Typography key={lang} lang={lang} color={index ? 'text.secondary' : 'text.primary'}>
                {FAILED[lang].message}
              </Typography>
            ))}
          </Box>
          <Button variant="contained" size="large" onClick={retry}>
            {LANGUAGES.map((lang, index) => (
              <span key={lang} lang={lang}>
                {index ? <>&nbsp;/ </> : null}
                {FAILED[lang].retry}
              </span>
            ))}
          </Button>
        </>
      )}
    </Box>
  );
}
