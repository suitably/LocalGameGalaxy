import React, { useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Tabs,
  Tab,
  Box,
  Grid,
} from '@mui/material';
import StyleIcon from '@mui/icons-material/StyleRounded';
import FolderOpenIcon from '@mui/icons-material/FolderOpenRounded';
import { useTranslation } from 'react-i18next';
import { listUserGames, partyPickerEntries, type PartyPickerTab } from '../../../lib/catalog/views';
import type { CatalogEntry, UserGameSummary } from '../../../lib/catalog/types';
import type { PartyGameType } from '../../../modules/party';
import { EmptyState } from '../../../components/common/EmptyState';
import { ErrorState } from '../../../components/common/ErrorState';
import { ListSkeleton } from '../../../components/common/ListSkeleton';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { PartyPickerCard } from './PartyPickerCard';
import { PartyCatalogCard } from './PartyCatalogCard';

const NO_GAMES: UserGameSummary[] = [];

const loadCustomGames = async () =>
  (await listUserGames('tabletop')).filter((g) => g.supportedModes.includes('party_multi_device'));

interface PartyGamePickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelectGame: (gameType: PartyGameType, tabletopGameId?: string) => void;
}

export const PartyGamePickerModal: React.FC<PartyGamePickerModalProps> = ({
  open,
  onClose,
  onSelectGame,
}) => {
  const { t } = useTranslation();
  const [tabIndex, setTabIndex] = useState(0);
  const custom = useAsyncResource(open && tabIndex === 2 ? loadCustomGames : null, NO_GAMES);

  const pick = (gameType: PartyGameType, id?: string) => () => {
    onSelectGame(gameType, id);
    onClose();
  };
  const pickEntry = (entry: CatalogEntry) =>
    entry.launch.type === 'tabletop'
      ? pick('tabletop', entry.id)
      : pick(entry.party?.gameType ?? 'tabletop');
  const catalogTab = (tab: PartyPickerTab) =>
    grid(
      partyPickerEntries(tab).map((entry) => (
        <PartyCatalogCard key={entry.id} entry={entry} onClick={pickEntry(entry)} />
      )),
    );
  const grid = (cards: React.ReactNode[]) => (
    <Grid container spacing={2}>
      {cards.map((card, i) => (
        <Grid size={{ xs: 12 }} key={i}>
          {card}
        </Grid>
      ))}
    </Grid>
  );

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t('party.select_game_title')}</DialogTitle>
      <Box sx={{ borderBottom: 1, borderColor: 'divider', px: 2 }}>
        <Tabs
          value={tabIndex}
          onChange={(_, v) => setTabIndex(v)}
          variant="scrollable"
          scrollButtons="auto"
        >
          <Tab label={t('party.tab_party')} />
          <Tab label={t('party.tab_tabletop')} />
          <Tab label={t('party.tab_custom')} />
        </Tabs>
      </Box>

      <DialogContent sx={{ p: 2.5 }}>
        {tabIndex === 0 && catalogTab('party')}
        {tabIndex === 1 && catalogTab('table')}

        {tabIndex === 2 &&
          (custom.loading ? (
            <ListSkeleton rows={3} rowHeight={72} />
          ) : custom.error ? (
            <ErrorState
              message={t('party.custom_tabletop_failed')}
              onRetry={() => void custom.reload()}
            />
          ) : custom.data.length === 0 ? (
            <EmptyState
              icon={<FolderOpenIcon sx={{ fontSize: 48 }} />}
              message={t('party.no_custom_tabletop')}
            />
          ) : (
            grid(
              custom.data.map((g) => (
                <PartyPickerCard
                  icon={<StyleIcon sx={{ fontSize: 36, color: 'piece.green' }} />}
                  title={g.name}
                  desc={t('party.custom_game_info', {
                    min: g.minPlayers,
                    max: g.maxPlayers,
                    cards: g.cardCount,
                  })}
                  chip={t('party.party_ready')}
                  onClick={pick('tabletop', g.id)}
                />
              )),
            )
          ))}
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
      </DialogActions>
    </Dialog>
  );
};
