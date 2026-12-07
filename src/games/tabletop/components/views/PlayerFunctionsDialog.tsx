/**
 * What players may use on their phones, set by the host [ID: COMP-TABLETOP-PLAYER-FUNCTIONS]
 *
 * #926: the host turns "see cards" / "give cards" on or off and, per card pile, play area, die,
 * counter or tool, whether phones offer it; each of them can be renamed here too, so the phones
 * only list what matters, under names that fit the game. Locks: `logic/playerLocks.ts`.
 */
import React, { useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  ListSubheader,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { TabletopAction } from '../../logic/tabletopReducer';
import type { TabletopGameDefinition, TabletopWidget } from '../../logic/types';
import {
  HAND_REQUEST_KINDS,
  handRequestLocked,
  isLockedForPlayers,
  lockableWidgets,
} from '../../logic/playerLocks';

interface PlayerFunctionsDialogProps {
  game: TabletopGameDefinition;
  dispatch: React.Dispatch<TabletopAction>;
  onClose: () => void;
}

const WidgetRow: React.FC<{
  widget: TabletopWidget;
  dispatch: React.Dispatch<TabletopAction>;
}> = ({ widget, dispatch }) => {
  const { t } = useTranslation();
  const patch = (changes: Partial<TabletopWidget>) =>
    dispatch({ type: 'PATCH_WIDGETS', payload: { patches: { [widget.id]: changes } } });
  return (
    <Stack direction="row" spacing={1} alignItems="center">
      <TextField
        size="small"
        fullWidth
        label={t('games.tabletop.playerFunctions.name')}
        placeholder={widget.id}
        value={widget.label ?? ''}
        onChange={(e) => patch({ label: e.target.value || undefined })}
      />
      <Switch
        checked={!isLockedForPlayers(widget)}
        onChange={(e) => patch({ lockedForPlayers: e.target.checked ? undefined : true })}
        slotProps={{
          input: {
            'aria-label': t('games.tabletop.playerFunctions.usable', {
              name: widget.label || widget.id,
            }),
          },
        }}
      />
    </Stack>
  );
};

export const PlayerFunctionsDialog: React.FC<PlayerFunctionsDialogProps> = ({
  game,
  dispatch,
  onClose,
}) => {
  const { t } = useTranslation();
  const k = (key: string) => t(`games.tabletop.playerFunctions.${key}`);
  // Rows keep the order they had when the dialog opened: a row must not jump while it is renamed.
  const [order] = useState(() =>
    lockableWidgets(game.widgets).flatMap((section) => section.widgets.map((w) => w.id)),
  );
  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  const sections = lockableWidgets(game.widgets).map((section) => ({
    ...section,
    widgets: [...section.widgets].sort((a, b) => rank(a.id) - rank(b.id)),
  }));
  const setKind = (kind: (typeof HAND_REQUEST_KINDS)[number], allowed: boolean) =>
    dispatch({
      type: 'LOCK_HAND_REQUESTS',
      payload: {
        kinds: HAND_REQUEST_KINDS.filter((other) =>
          other === kind ? !allowed : handRequestLocked(game, other),
        ),
      },
    });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" scroll="paper">
      <DialogTitle>{k('title')}</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {k('hint')}
        </Typography>
        <ListSubheader disableGutters>{k('handRequests')}</ListSubheader>
        <Stack>
          {HAND_REQUEST_KINDS.map((kind) => (
            <FormControlLabel
              key={kind}
              control={
                <Switch
                  checked={!handRequestLocked(game, kind)}
                  onChange={(e) => setKind(kind, e.target.checked)}
                />
              }
              label={k(kind === 'view' ? 'seeCards' : 'giveCards')}
            />
          ))}
        </Stack>
        {sections.map(({ group, widgets }) => (
          <React.Fragment key={group}>
            <ListSubheader disableGutters sx={{ mt: 1 }}>
              {k(`group_${group}`)}
            </ListSubheader>
            <Stack spacing={1.5} sx={{ pt: 1 }}>
              {widgets.map((w) => (
                <WidgetRow key={w.id} widget={w} dispatch={dispatch} />
              ))}
            </Stack>
          </React.Fragment>
        ))}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogActions>
    </Dialog>
  );
};
