import React, { useId } from 'react';
import { Box, TextField, InputAdornment, IconButton, Collapse } from '@mui/material';
import SearchIcon from '@mui/icons-material/SearchRounded';
import CloseIcon from '@mui/icons-material/CloseRounded';
import PublicIcon from '@mui/icons-material/PublicRounded';
import { useTranslation } from 'react-i18next';
import { ActiveFilterChips, FilterButton, FilterPanel } from './LibraryFilters';
import { SortMenuButton } from './MelodiqSearchControls';
import { type ActiveFilters, type SortOption } from '../hooks/useSearchFilters';

interface MelodiqSearchBarProps {
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  isOnlineSearch: boolean;
  setIsOnlineSearch: (s: boolean) => void;
  showFilters: boolean;
  setShowFilters: (s: boolean | ((prev: boolean) => boolean)) => void;
  sortOption?: SortOption;
  setSortOption?: (s: SortOption) => void;
  activeFilters: ActiveFilters;
  setActiveFilters: (f: ActiveFilters | ((prev: ActiveFilters) => ActiveFilters)) => void;
  filterOptions: ActiveFilters;
  filterCount: number;
  clearFilters: () => void;
  filteredSongsLength: number;
  totalSongsLength: number;
  canSearchOnline?: boolean;
}

export const MelodiqSearchBar: React.FC<MelodiqSearchBarProps> = ({
  searchQuery,
  setSearchQuery,
  isOnlineSearch,
  setIsOnlineSearch,
  showFilters,
  setShowFilters,
  sortOption,
  setSortOption,
  activeFilters,
  setActiveFilters,
  filterOptions,
  filterCount,
  clearFilters,
  filteredSongsLength,
  totalSongsLength,
  canSearchOnline = true,
}) => {
  const { t } = useTranslation();
  const panelId = useId();
  const panelOpen = showFilters && !isOnlineSearch;
  const chipsShown = filterCount > 0 && !isOnlineSearch;
  const filterProps = { activeFilters, setActiveFilters, filteredSongsLength, totalSongsLength };
  return (
    <Box sx={{ flexShrink: 0 }}>
      <Box
        sx={{
          bgcolor: 'background.paper',
          pl: { xs: 2, sm: 3 },
          pr: { xs: 1, sm: 1.5 },
          py: 1,
          mb: panelOpen || chipsShown ? 0 : 2,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
        }}
      >
        <TextField
          placeholder={t('melodiq.search_placeholder')}
          variant="outlined"
          size="small"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon color="action" />
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end">
                {searchQuery && (
                  <IconButton
                    aria-label={t('melodiq.a11y.clear_search')}
                    size="small"
                    onClick={() => setSearchQuery('')}
                  >
                    <CloseIcon fontSize="small" />
                  </IconButton>
                )}
                {canSearchOnline && (
                  <IconButton
                    aria-label={t('melodiq.a11y.online_search')}
                    onClick={() => setIsOnlineSearch(!isOnlineSearch)}
                    color={isOnlineSearch ? 'primary' : 'default'}
                    title={t('melodiq.search_online')}
                    size="small"
                  >
                    <PublicIcon fontSize="small" />
                  </IconButton>
                )}
              </InputAdornment>
            ),
          }}
          sx={{
            flexGrow: 1,
            '& .MuiOutlinedInput-root': {
              borderRadius: 999,
              bgcolor: 'action.disabledBackground',
              height: 40,
            },
          }}
        />

        {setSortOption && <SortMenuButton sortOption={sortOption} onSelect={setSortOption} />}

        {!isOnlineSearch && (
          <FilterButton
            activeFilters={activeFilters}
            open={showFilters}
            panelId={panelId}
            onClick={() => setShowFilters((prev) => !prev)}
          />
        )}
      </Box>

      {chipsShown && !showFilters && <ActiveFilterChips {...filterProps} />}

      <Collapse in={panelOpen} id={panelId}>
        <FilterPanel {...filterProps} filterOptions={filterOptions} clearFilters={clearFilters} />
      </Collapse>
    </Box>
  );
};
