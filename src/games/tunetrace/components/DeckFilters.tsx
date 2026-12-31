/**
 * Which cards of a deck the editor lists: a search, and what still needs work
 * [ID: GAME-TUNETRACE-DECK-FILTERS]
 */
import React from 'react';
import { Box, Chip, InputAdornment, TextField } from '@mui/material';
import SearchIcon from '@mui/icons-material/SearchRounded';
import { useTranslation } from 'react-i18next';
import type { DeckEditor } from '../hooks/useDeckEditor';
import { filterRows, ROW_FILTERS } from '../logic/deckRows';

type DeckFiltersProps = Pick<DeckEditor, 'rows' | 'query' | 'setQuery' | 'filter' | 'setFilter'>;

export const DeckFilters: React.FC<DeckFiltersProps> = ({
  rows,
  query,
  setQuery,
  filter,
  setFilter,
}) => {
  const { t } = useTranslation();
  return (
    <>
      <Box
        role="group"
        aria-label={t('games.tunetrace.edit.filters')}
        sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}
      >
        {ROW_FILTERS.map((option) => (
          <Chip
            key={option}
            clickable
            color={option === filter ? 'primary' : 'default'}
            variant={option === filter ? 'filled' : 'outlined'}
            aria-pressed={option === filter}
            label={`${t(`games.tunetrace.edit.filter.${option}`)} ${filterRows(rows, option).length}`}
            onClick={() => setFilter(option)}
          />
        ))}
      </Box>
      <Box sx={{ position: 'sticky', top: 0, zIndex: 1, py: 1, bgcolor: 'background.default' }}>
        <TextField
          fullWidth
          size="small"
          type="search"
          label={t('games.tunetrace.edit.search')}
          value={query}
          onChange={({ target }) => setQuery(target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon color="action" />
                </InputAdornment>
              ),
            },
          }}
        />
      </Box>
    </>
  );
};
