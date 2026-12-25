/**
 * One group of hub tiles with an optional heading [ID: COMP-HUB-SECTION]
 */
import React from 'react';
import { Box, Typography } from '@mui/material';
import { areaById } from '../../lib/areas';
import type { CatalogEntry } from '../../lib/catalog/types';
import { HubGameCard } from './HubGameCard';
import type { HubGame } from './HubGameIcon';

export const HubSection: React.FC<{
  title?: string;
  /** The title is the area of all entries. */
  titleIsArea?: boolean;
  entries: HubGame[];
  onOpen: (entry: CatalogEntry) => void;
  /** Second actions by entry id. */
  footers?: Record<string, React.ReactNode>;
}> = ({ title, titleIsArea = false, entries, onOpen, footers }) =>
  entries.length === 0 ? null : (
    <Box component="section" sx={{ mb: { xs: 4, sm: 6 } }}>
      {title && (
        <Typography variant="h4" component="h2" sx={{ mb: 2 }}>
          {title}
        </Typography>
      )}
      <Box
        sx={{
          display: 'grid',
          // As many columns as fit, so wide screens fill the row instead of growing three tiles (#923).
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',
          gap: { xs: 2, sm: 3 },
        }}
      >
        {entries.map((entry) => (
          <HubGameCard
            key={entry.id}
            game={entry}
            area={areaById(entry.area)}
            underAreaHeading={titleIsArea}
            titleLevel={title ? 'h3' : 'h2'}
            onOpen={() => onOpen(entry)}
            footer={footers?.[entry.id]}
          />
        ))}
      </Box>
    </Box>
  );
