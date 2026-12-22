/**
 * The helped player's choice of one helper [ID: COMP-TABLETOP-SCRIPT-HELP-DIALOG]
 */
import React from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';

interface CardHelpDialogProps {
  open: boolean;
  onClose: () => void;
  /** Everyone in the room but this player. */
  players: readonly { id: string; name: string }[];
  helperId: string | null;
  onChoose: (helperId: string | null) => void;
}

export const CardHelpDialog: React.FC<CardHelpDialogProps> = ({
  open,
  onClose,
  players,
  helperId,
  onChoose,
}) => {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{t('games.tabletop.scripted.help.menu')}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t('games.tabletop.scripted.help.explain')}
        </Typography>
        <RadioGroup
          aria-label={t('games.tabletop.scripted.help.menu')}
          value={helperId ?? ''}
          onChange={(_, value) => onChoose(value || null)}
        >
          <FormControlLabel
            value=""
            control={<Radio />}
            label={t('games.tabletop.scripted.help.nobody')}
          />
          {players.map((p) => (
            <FormControlLabel key={p.id} value={p.id} control={<Radio />} label={p.name} />
          ))}
        </RadioGroup>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogActions>
    </Dialog>
  );
};
