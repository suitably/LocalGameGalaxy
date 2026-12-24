import { Button, Stack } from '@mui/material';
import ServerIcon from '@mui/icons-material/CloudOffOutlined';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../../components/common/EmptyState';
import { ServerSetupDialog } from '../../../../components/connection/setup/ServerSetupDialog';

/** The Server tab without a server that answers: what it is for and how to get one (#1379). */
export function ServerNeeded({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  const [setup, setSetup] = useState(false);
  return (
    <Stack alignItems="center">
      <EmptyState
        icon={<ServerIcon fontSize="large" />}
        message={t('games.melodiq_notes.stage.server_needed')}
        actionLabel={t('games.melodiq_notes.stage.server_setup')}
        onAction={() => setSetup(true)}
      />
      <Button onClick={onRetry}>{t('common.retry')}</Button>
      <ServerSetupDialog
        open={setup}
        onClose={() => {
          setSetup(false);
          onRetry();
        }}
      />
    </Stack>
  );
}
