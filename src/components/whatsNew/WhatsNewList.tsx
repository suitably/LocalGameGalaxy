import React, { useState } from 'react';
import { Box, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { loadReleases, splitForSheet, type Release } from '../../lib/whatsNew/releases';
import { ErrorState } from '../common/ErrorState';
import { LoadingState } from '../common/LoadingState';
import { WhatsNewRelease } from './WhatsNewRelease';

/** The releases after `since` (or the newest one), older ones behind "Earlier versions". */
export const WhatsNewList: React.FC<{ since: string | null }> = ({ since }) => {
  const { t } = useTranslation();
  const [showEarlier, setShowEarlier] = useState(false);
  const { data, error, reload } = useAsyncResource<Release[] | null>(loadReleases, null);

  if (error)
    return <ErrorState message={t('whats_new.load_failed')} onRetry={() => void reload()} />;
  if (!data) return <LoadingState />;
  const { shown, earlier } = splitForSheet(data, since);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {(showEarlier ? data : shown).map((release) => (
        <WhatsNewRelease key={release.version} release={release} />
      ))}
      {earlier.length > 0 && !showEarlier && (
        <Button variant="outlined" onClick={() => setShowEarlier(true)} sx={{ minHeight: 44 }}>
          {t('whats_new.earlier')}
        </Button>
      )}
    </Box>
  );
};
