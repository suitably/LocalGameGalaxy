/**
 * What the table page shows until the table is there: loading, waiting for the host, or the
 * load error [ID: COMP-TABLETOP-LOAD-SCREEN]
 */
import { Box, Button, CircularProgress, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { TableLoadView } from '../../logic/tabletopRoute';

interface TableLoadScreenProps {
  view: Exclude<TableLoadView, 'table'>;
  error: string | null;
  onBack: () => void;
}

export function TableLoadScreen({ view, error, onBack }: TableLoadScreenProps) {
  const { t } = useTranslation();

  if (view === 'loading') {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" height="100%">
        <CircularProgress />
      </Box>
    );
  }

  const waiting = view === 'waiting_for_host';
  return (
    <Box
      display="flex"
      flexDirection="column"
      alignItems="center"
      justifyContent="center"
      height="100%"
      p={3}
      gap={1}
      textAlign="center"
    >
      {waiting && <CircularProgress sx={{ mb: 1 }} />}
      <Typography color={waiting ? 'text.primary' : 'error'} variant="h6">
        {waiting ? t('games.tabletop.waiting_for_host') : error}
      </Typography>
      {waiting && (
        <Typography color="text.secondary" variant="body2">
          {t('games.tabletop.waiting_for_host_hint')}
        </Typography>
      )}
      <Button variant="outlined" onClick={onBack} sx={{ mt: 1 }}>
        {t('games.tabletop.backToOverview')}
      </Button>
    </Box>
  );
}
