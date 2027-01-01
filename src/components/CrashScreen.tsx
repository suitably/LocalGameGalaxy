/**
 * What a crashed screen shows instead of itself: ways out and a filled-in report [ID: COMP-CRASH-SCREEN]
 */
import { Box, Button, Stack, Typography } from '@mui/material';
import { Capacitor } from '@capacitor/core';
import { useTranslation } from 'react-i18next';
import { appVersion } from '../lib/appVersion';
import { openFeedbackWith } from '../lib/feedbackDialog';
import { crashReport, reportDevice, reportFormUrl, reportScreen } from '../lib/feedbackReport';
import { useIsTouchDevice } from '../hooks/useBreakpoint';

interface CrashScreenProps {
  error: Error | null;
  /** Internal name for the report, not shown. */
  componentName: string;
  onRetry: () => void;
}

export function CrashScreen({ error, componentName, onRetry }: CrashScreenProps) {
  const { t } = useTranslation();
  const isTouchDevice = useIsTouchDevice();

  const report = () => {
    const draft = crashReport(componentName, error);
    if (openFeedbackWith(draft)) return;
    // Without the layout there is no dialog: GitHub's form with the same text
    const { url } = reportFormUrl(draft, {
      version: appVersion(),
      screen: reportScreen(window.location.pathname),
      device: reportDevice(isTouchDevice, Capacitor.isNativePlatform()),
    });
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <Box
      role="alert"
      sx={{
        m: 2,
        p: { xs: 2, sm: 4 },
        bgcolor: 'background.paper',
        border: 1,
        borderColor: 'error.main',
        borderRadius: 2,
        textAlign: 'center',
        overflowY: 'auto',
      }}
    >
      <Typography variant="h5" component="p" color="error" gutterBottom>
        {t('common.crash.title')}
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        {t('common.crash.hint')}
      </Typography>
      <Stack direction="row" justifyContent="center" flexWrap="wrap" useFlexGap gap={1}>
        <Button variant="contained" onClick={onRetry}>
          {t('common.retry')}
        </Button>
        <Button variant="outlined" onClick={() => window.location.reload()}>
          {t('common.reloadPage')}
        </Button>
        {/* A full load, not a route change: what crashed may be the layout around the pages. */}
        <Button variant="outlined" onClick={() => window.location.assign('/')}>
          {t('common.home')}
        </Button>
        <Button onClick={report}>{t('feedback.title')}</Button>
      </Stack>
      {error?.message && (
        <Box component="details" sx={{ mt: 2, color: 'text.secondary', userSelect: 'text' }}>
          <summary>{t('common.crash.details')}</summary>
          <Typography variant="body2" sx={{ mt: 1, overflowWrap: 'anywhere' }}>
            {error.message}
          </Typography>
        </Box>
      )}
    </Box>
  );
}
