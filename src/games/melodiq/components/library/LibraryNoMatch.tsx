import React from 'react';
import { Box, Button } from '@mui/material';
import PublicIcon from '@mui/icons-material/PublicRounded';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../../components/common/EmptyState';

interface LibraryNoMatchProps {
  /** Shows the whole library again. */
  onClear: () => void;
  /** Looks for the same words online; none where that is not possible. */
  onSearchOnline?: () => void;
}

/** The library has songs, but none for the search and filters (#2360). */
export const LibraryNoMatch: React.FC<LibraryNoMatchProps> = ({ onClear, onSearchOnline }) => {
  const { t } = useTranslation();
  return (
    <Box sx={{ mt: 4, textAlign: 'center' }}>
      <EmptyState
        dense
        message={t('melodiq.library.no_results')}
        actionLabel={t('melodiq.library.clear_search_and_filters')}
        onAction={onClear}
      />
      {onSearchOnline && (
        <Button size="small" startIcon={<PublicIcon />} onClick={onSearchOnline}>
          {t('melodiq.search_online')}
        </Button>
      )}
    </Box>
  );
};
