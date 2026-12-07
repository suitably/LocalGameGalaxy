/**
 * The host's "Player areas": what players get, and a list of every area [ID: COMP-TABLETOP-PLAYER-AREAS]
 *
 * #928: the host picks no extra areas, one per player (hidden until its player shows it) or two
 * (one everyone sees, one only the player sees). The list below names each seat's areas, the
 * game's own zones of that seat included, shown or hidden as the player set them: a shown area
 * names its pieces, a hidden one only counts them. A choice that would show hidden pieces to
 * everyone (it removes the area they lie in) asks first. Rules: `logic/playerAreas.ts`.
 */
import React, { useState } from 'react';
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  List,
  ListItem,
  ListItemText,
  ListSubheader,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from '@mui/material';
import VisibilityIcon from '@mui/icons-material/VisibilityRounded';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffRounded';
import { useTranslation } from 'react-i18next';
import type { TabletopGameDefinition } from '../../logic/types';
import {
  areaOverview,
  isPlayerAreaMode,
  piecesUncoveredBy,
  PLAYER_AREA_MODES,
} from '../../logic/playerAreas';
import type { PlayerAreaMode } from '../../logic/playerAreas';
import { ConfirmDialog } from '../../../../components/common/ConfirmDialog';
import type { AreaOverview } from '../../logic/playerAreas';
import type { PlayerAreasMenu } from '../../hooks/usePlayerAreas';

interface PlayerAreasDialogProps {
  game: TabletopGameDefinition;
  menu: PlayerAreasMenu;
  onClose: () => void;
}

const MAX_NAMES = 8;

const AreaRow: React.FC<{ area: AreaOverview }> = ({ area }) => {
  const { t } = useTranslation();
  const k = (key: string, opts: Record<string, unknown> = {}) =>
    t(`games.tabletop.playerAreas.${key}`, opts);
  const more = area.names.length - MAX_NAMES;
  const names = area.names.slice(0, MAX_NAMES).join(', ') + (more > 0 ? ` +${more}` : '');
  return (
    <ListItem disableGutters>
      <ListItemText
        primary={
          <Stack direction="row" spacing={1} alignItems="center">
            {/* A game's own zone keeps its name ("Cup"); a player area is named by its seat. */}
            {!area.zone.playerArea && area.zone.label && (
              <Typography variant="body2">{area.zone.label}</Typography>
            )}
            <Chip
              size="small"
              color={area.shown ? 'success' : 'default'}
              icon={area.shown ? <VisibilityIcon /> : <VisibilityOffIcon />}
              label={k(area.shown ? 'shown' : 'hidden')}
            />
            <Typography variant="body2">{k('pieces', { count: area.count })}</Typography>
          </Stack>
        }
        secondary={area.shown && names ? names : undefined}
      />
    </ListItem>
  );
};

export const PlayerAreasDialog: React.FC<PlayerAreasDialogProps> = ({ game, menu, onClose }) => {
  const { t } = useTranslation();
  const k = (key: string) => t(`games.tabletop.playerAreas.${key}`);
  const seats = areaOverview(game);
  // A choice that removes hidden areas with pieces in them waits for the host's confirmation.
  const [pending, setPending] = useState<{ mode: PlayerAreaMode; count: number } | null>(null);
  const choose = (mode: PlayerAreaMode) => {
    const count = piecesUncoveredBy(game, mode);
    if (count > 0) setPending({ mode, count });
    else menu.setMode(mode);
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" scroll="paper">
      <DialogTitle>{k('title')}</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {k('hint')}
        </Typography>
        <RadioGroup
          value={menu.mode}
          onChange={(e) => isPlayerAreaMode(e.target.value) && choose(e.target.value)}
        >
          {PLAYER_AREA_MODES.map((mode) => (
            <FormControlLabel
              key={mode}
              value={mode}
              control={<Radio />}
              label={k(`mode_${mode}`)}
            />
          ))}
        </RadioGroup>
        <ListSubheader disableGutters sx={{ mt: 1 }}>
          {k('list')}
        </ListSubheader>
        {seats.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            {k('empty')}
          </Typography>
        )}
        {seats.map(({ seat, areas }) => (
          <List
            key={seat}
            dense
            disablePadding
            subheader={
              <Typography variant="subtitle2" sx={{ mt: 1 }}>
                {menu.names[seat] ??
                  areas.find((a) => a.zone.label)?.zone.label ??
                  t('games.tabletop.playerN', { n: seat + 1 })}
              </Typography>
            }
          >
            {areas.map((area) => (
              <AreaRow key={area.zone.id} area={area} />
            ))}
          </List>
        ))}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogActions>
      <ConfirmDialog
        open={pending !== null}
        title={k('uncoverTitle')}
        message={t('games.tabletop.playerAreas.uncover', { count: pending?.count ?? 0 })}
        confirmText={k('uncoverConfirm')}
        confirmColor="warning"
        onConfirm={() => {
          if (pending) menu.setMode(pending.mode);
          setPending(null);
        }}
        onCancel={() => setPending(null)}
      />
    </Dialog>
  );
};
