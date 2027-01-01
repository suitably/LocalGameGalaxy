import React, { useState } from 'react';
import { Box, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { appVersion } from '../../lib/appVersion';
import {
  loadReleases,
  loadUnreleased,
  releaseVersion,
  shortVersion,
  splitForSheet,
} from '../../lib/whatsNew/releases';
import { ErrorState } from '../common/ErrorState';
import { LoadingState } from '../common/LoadingState';
import { WhatsNewRelease } from './WhatsNewRelease';

const load = async () => {
  const [unreleased, releases] = await Promise.all([loadUnreleased(), loadReleases()]);
  return { unreleased, releases };
};
type News = Awaited<ReturnType<typeof load>>;

/** What this build has on top of its release, the releases after `since` (or the newest one), older ones behind "Earlier versions". */
export const WhatsNewList: React.FC<{ since: string | null }> = ({ since }) => {
  const { t } = useTranslation();
  const [showEarlier, setShowEarlier] = useState(false);
  const { data, error, reload } = useAsyncResource<News | null>(load, null);

  if (error)
    return <ErrorState message={t('whats_new.load_failed')} onRetry={() => void reload()} />;
  if (!data) return <LoadingState />;
  const { shown, earlier } = splitForSheet(data.releases, since);
  const version = releaseVersion(appVersion());

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {version && data.unreleased.length > 0 && (
        <WhatsNewRelease
          title={t('whats_new.since', { version: shortVersion(version) })}
          items={data.unreleased}
        />
      )}
      {(showEarlier ? data.releases : shown).map((release) => (
        <WhatsNewRelease
          key={release.version}
          title={t('whats_new.version', { version: shortVersion(release.version) })}
          date={release.date}
          items={release.items}
        />
      ))}
      {earlier.length > 0 && !showEarlier && (
        <Button variant="outlined" onClick={() => setShowEarlier(true)} sx={{ minHeight: 44 }}>
          {t('whats_new.earlier')}
        </Button>
      )}
    </Box>
  );
};
