import React from 'react';
import { Badge, Box, Button, Card, Chip, IconButton, Typography } from '@mui/material';
import FilterListIcon from '@mui/icons-material/FilterListRounded';
import { useTranslation } from 'react-i18next';
import { MultiFilterSelect } from '../../../components/common/MultiFilterSelect';
import { FACETS, activeFilterCount, type ActiveFilters } from '../logic/songFilters';

interface FilterButtonProps {
  activeFilters: ActiveFilters;
  open: boolean;
  /** Id of the panel the button opens. */
  panelId: string;
  onClick: () => void;
}

/** Opens the filter panel; coloured and numbered while a filter is on. */
export const FilterButton: React.FC<FilterButtonProps> = ({
  activeFilters,
  open,
  panelId,
  onClick,
}) => {
  const { t } = useTranslation();
  const count = activeFilterCount(activeFilters);
  return (
    <IconButton
      aria-label={count > 0 ? t('melodiq.a11y.filters_on', { count }) : t('melodiq.a11y.filters')}
      aria-expanded={open}
      aria-controls={panelId}
      onClick={onClick}
      color={count > 0 ? 'primary' : 'inherit'}
      size="large"
      sx={{ flexShrink: 0 }}
    >
      <Badge badgeContent={count} color="primary">
        <FilterListIcon />
      </Badge>
    </IconButton>
  );
};

interface LibraryFiltersProps {
  activeFilters: ActiveFilters;
  setActiveFilters: (update: (prev: ActiveFilters) => ActiveFilters) => void;
  filteredSongsLength: number;
  totalSongsLength: number;
}

const SongCount: React.FC<{ filtered: number; total: number }> = ({ filtered, total }) => {
  const { t } = useTranslation();
  return (
    <Typography variant="body2" color="text.secondary" sx={{ ml: 'auto', flexShrink: 0 }}>
      {t('melodiq.songs_count', { filtered, total })}
    </Typography>
  );
};

interface FilterPanelProps extends LibraryFiltersProps {
  /** The values the library has for each facet. */
  filterOptions: ActiveFilters;
  clearFilters: () => void;
}

export const FilterPanel: React.FC<FilterPanelProps> = ({
  activeFilters,
  setActiveFilters,
  filterOptions,
  clearFilters,
  filteredSongsLength,
  totalSongsLength,
}) => {
  const { t } = useTranslation();
  return (
    <Card sx={{ p: 2, display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center' }}>
      {FACETS.map((facet) => (
        <MultiFilterSelect
          key={facet}
          label={t(`melodiq.${facet}`)}
          options={filterOptions[facet]}
          value={activeFilters[facet]}
          onChange={(values) => setActiveFilters((prev) => ({ ...prev, [facet]: values }))}
          minWidth={130}
          maxWidth={220}
        />
      ))}
      {activeFilterCount(activeFilters) > 0 && (
        <Button
          size="small"
          onClick={clearFilters}
          color="inherit"
          variant="outlined"
          sx={{ borderRadius: 999 }}
        >
          {t('melodiq.clear_filters')}
        </Button>
      )}
      <SongCount filtered={filteredSongsLength} total={totalSongsLength} />
    </Card>
  );
};

/** The values that are on, for the closed panel: one row, a tap takes a value off. */
export const ActiveFilterChips: React.FC<LibraryFiltersProps> = ({
  activeFilters,
  setActiveFilters,
  filteredSongsLength,
  totalSongsLength,
}) => {
  const { t } = useTranslation();
  if (activeFilterCount(activeFilters) === 0) return null;
  return (
    <Box
      sx={{ display: 'flex', alignItems: 'center', gap: 1, px: { xs: 2, sm: 3 }, pb: 1 }}
      role="group"
      aria-label={t('melodiq.a11y.filters')}
    >
      <Box sx={{ display: 'flex', gap: 1, py: 1, minWidth: 0, overflowX: 'auto' }}>
        {FACETS.flatMap((facet) =>
          activeFilters[facet].map((value) => {
            const remove = () =>
              setActiveFilters((prev) => ({
                ...prev,
                [facet]: prev[facet].filter((v) => v !== value),
              }));
            return (
              <Chip
                key={`${facet}:${value}`}
                label={value}
                aria-label={t('melodiq.a11y.remove_filter', { value })}
                onClick={remove}
                onDelete={remove}
                sx={{ flexShrink: 0 }}
              />
            );
          }),
        )}
      </Box>
      <SongCount filtered={filteredSongsLength} total={totalSongsLength} />
    </Box>
  );
};
