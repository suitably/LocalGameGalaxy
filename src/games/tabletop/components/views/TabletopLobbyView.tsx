/**
 * The Spieltisch: the user's own and imported games, on the tiles of the hub [ID: GAME-TABLETOP-LOBBY]
 *
 * The app's own card, board and dice games are tiles of the hub and are not listed again (#2485).
 */
import React, { useState } from 'react';
import { Box, Button, Card, Typography } from '@mui/material';
import FolderOpenIcon from '@mui/icons-material/FolderOpenRounded';
import SettingsIcon from '@mui/icons-material/SettingsRounded';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../../components/common/EmptyState';
import { ErrorState } from '../../../../components/common/ErrorState';
import { LoadingState } from '../../../../components/common/LoadingState';
import { PlayModeSheet } from '../../../../components/common/PlayModeSheet';
import { GameTile } from '../../../../components/games/GameTile';
import { GameTileGrid } from '../../../../components/games/GameTileGrid';
import { useAsyncResource } from '../../../../hooks/useAsyncResource';
import {
  directModeOf,
  playModesOf,
  routeFor,
  type PlayMode,
} from '../../../../lib/catalog/tableCatalog';
import { listTabletopGames } from '../../logic/tabletopStorage';
import type { TabletopGameSummary } from '../../logic/types';
import { GameManagerDialog } from '../manager/GameManagerDialog';

interface TabletopLobbyViewProps {
  /** Opens a route (local tabletop, or the party lobby with the game). */
  onOpen: (route: string) => void;
  /** Workshop item to import, from "played tonight" (`?workshop=`): opens the import dialog. */
  workshopId?: string | null;
}

/** `null` until the list was read once. */
const NOT_READ: TabletopGameSummary[] | null = null;

const routeOf = (id: string, mode: PlayMode) => routeFor({ id, kind: 'tabletop' }, mode);

export const TabletopLobbyView: React.FC<TabletopLobbyViewProps> = ({ onOpen, workshopId }) => {
  const { t } = useTranslation();
  const [managerOpen, setManagerOpen] = useState(Boolean(workshopId));
  const [choosing, setChoosing] = useState<TabletopGameSummary | null>(null);
  const { data: games, error, reload } = useAsyncResource(listTabletopGames, NOT_READ);

  // Open straight away when there is nothing to ask (`directModeOf`); else ask how to play.
  const play = (game: TabletopGameSummary) => {
    const mode = directModeOf({ kind: 'tabletop', modes: playModesOf(game.supportedModes) });
    if (mode) onOpen(routeOf(game.id, mode));
    else setChoosing(game);
  };

  const list = () => {
    if (error) {
      return (
        <Card>
          <ErrorState message={t('party.custom_tabletop_failed')} onRetry={() => void reload()} />
        </Card>
      );
    }
    if (!games) return <LoadingState />;
    if (games.length === 0) {
      return (
        <Card>
          <EmptyState
            icon={<FolderOpenIcon sx={{ fontSize: 48 }} />}
            message={t('games.tabletop.no_own_games')}
          />
        </Card>
      );
    }
    return (
      <GameTileGrid>
        {games.map((game) => (
          <GameTile
            key={game.id}
            title={game.name}
            desc={t('games.tabletop.custom_game_meta', {
              min: game.minPlayers,
              max: game.maxPlayers,
            })}
            area="cards"
            areaLabel="never"
            titleLevel="h2"
            onOpen={() => play(game)}
          />
        ))}
      </GameTileGrid>
    );
  };

  return (
    // The page gutter of the hub (`MainLayout`).
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        px: { xs: 2, sm: 3 },
        py: { xs: 2, sm: 3, md: 4 },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 1.5,
          mb: 3,
        }}
      >
        <Typography variant="body1" color="text.secondary">
          {t('games.tabletop.subtitle')}
        </Typography>
        <Button
          variant="outlined"
          startIcon={<SettingsIcon />}
          onClick={() => setManagerOpen(true)}
        >
          {t('games.tabletop.manage_games')}
        </Button>
      </Box>

      {list()}

      <PlayModeSheet
        gameTitle={choosing?.name ?? null}
        onClose={() => setChoosing(null)}
        onChoose={(mode) => {
          if (choosing) onOpen(routeOf(choosing.id, mode));
          setChoosing(null);
        }}
      />

      <GameManagerDialog
        open={managerOpen}
        initialWorkshopId={workshopId}
        onClose={() => {
          setManagerOpen(false);
          void reload();
        }}
        onPlayParty={(id) => onOpen(routeOf(id, 'own_devices'))}
        onPlayLocal={(id) => onOpen(routeOf(id, 'shared_device'))}
      />
    </Box>
  );
};
