import React, { useMemo } from 'react';
import { Box, Grid } from '@mui/material';
import { Virtuoso, VirtuosoGrid, type GridComponents } from 'react-virtuoso';
import { useMelodiqSettings } from '../hooks/settingsContextCore';
import { cardGridSizes, type GridSizes } from '../logic/songGrid';

interface SongBrowseListProps {
  viewMode: 'list' | 'grid';
  totalCount: number;
  renderCard: (index: number) => React.ReactNode;
  renderRow: (index: number) => React.ReactNode;
}

// Defined once so Virtuoso does not remount the items on every render; sizes arrive as context.
const gridComponents: GridComponents<GridSizes> = {
  List: React.forwardRef<HTMLDivElement, React.ComponentPropsWithoutRef<'div'>>(
    ({ style, className, children }, ref) => (
      <Grid container spacing={2} style={style} className={className} ref={ref} id="song-grid">
        {children}
      </Grid>
    ),
  ),
  Item: ({ context, children, ...rest }) => (
    <Grid size={context} {...rest}>
      {children}
    </Grid>
  ),
};

/** Virtualised song grid (card-size aware) or list, shared by the local and online song views. */
export const SongBrowseList: React.FC<SongBrowseListProps> = ({
  viewMode,
  totalCount,
  renderCard,
  renderRow,
}) => {
  const { settings } = useMelodiqSettings();
  const sizes = useMemo(
    () => cardGridSizes(settings.cardSize, settings.customTarget),
    [settings.cardSize, settings.customTarget],
  );

  return (
    <Box sx={{ flex: '1 1 0', minHeight: 0, position: 'relative', px: { xs: 1, sm: 2 }, pb: 2 }}>
      {viewMode === 'grid' ? (
        <VirtuosoGrid
          style={{ height: '100%', width: '100%' }}
          totalCount={totalCount}
          components={gridComponents}
          context={sizes}
          itemContent={renderCard}
        />
      ) : (
        <Virtuoso
          style={{ height: '100%', width: '100%' }}
          totalCount={totalCount}
          itemContent={(index) => <Box sx={{ px: 2, py: 0.5 }}>{renderRow(index)}</Box>}
        />
      )}
    </Box>
  );
};
