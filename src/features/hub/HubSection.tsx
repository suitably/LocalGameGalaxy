/**
 * One group of hub tiles with an optional heading [ID: COMP-HUB-SECTION]
 */
import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { GameTile } from '../../components/games/GameTile';
import { GameTileGrid } from '../../components/games/GameTileGrid';
import type { CatalogEntry } from '../../lib/catalog/types';
import type { HubGame } from './hubSections';

export const HubSection: React.FC<{
  title?: string;
  /** The title is the area of all entries. */
  titleIsArea?: boolean;
  entries: HubGame[];
  onOpen: (entry: CatalogEntry) => void;
  /** Second actions by entry id. */
  footers?: Record<string, React.ReactNode>;
}> = ({ title, titleIsArea = false, entries, onOpen, footers }) => {
  const { t } = useTranslation();
  if (entries.length === 0) return null;
  return (
    <Box component="section" sx={{ mb: { xs: 4, sm: 6 } }}>
      {title && (
        <Typography variant="h4" component="h2" sx={{ mb: 2 }}>
          {title}
        </Typography>
      )}
      <GameTileGrid>
        {entries.map((entry) => (
          <GameTile
            key={entry.id}
            title={t(entry.titleKey, entry.title)}
            desc={t(entry.descKey)}
            area={entry.area}
            icon={entry.icon}
            areaLabel={titleIsArea ? 'wide' : 'always'}
            titleLevel={title ? 'h3' : 'h2'}
            onOpen={() => onOpen(entry)}
            footer={footers?.[entry.id]}
          />
        ))}
      </GameTileGrid>
    </Box>
  );
};
