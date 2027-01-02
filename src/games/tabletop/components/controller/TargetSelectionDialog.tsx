import React from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  List,
  ListItemButton,
  ListItemText,
  ListItemIcon,
} from '@mui/material';
import LayersIcon from '@mui/icons-material/LayersRounded';
import { useTranslation } from 'react-i18next';
import { holderContents } from '../../logic/holderPile';
import type { HolderWidget, TabletopWidget } from '../../logic/types';

interface TargetSelectionDialogProps {
  open: boolean;
  targets: HolderWidget[];
  widgets: Record<string, TabletopWidget>;
  onSelectTarget: (holderId: string) => void;
  onClose: () => void;
}

export const TargetSelectionDialog: React.FC<TargetSelectionDialogProps> = ({
  open,
  targets,
  widgets,
  onSelectTarget,
  onClose,
}) => {
  const { t } = useTranslation();

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{t('games.tabletop.choose_target')}</DialogTitle>
      <DialogContent dividers sx={{ p: 1 }}>
        <List disablePadding>
          {targets.map((target) => (
            <ListItemButton
              key={target.id}
              onClick={() => {
                onSelectTarget(target.id);
                onClose();
              }}
              sx={{ borderRadius: 2, mb: 0.5 }}
            >
              <ListItemIcon>
                <LayersIcon color="primary" />
              </ListItemIcon>
              <ListItemText
                primary={target.label || t('games.tabletop.target_default')}
                secondary={t('games.tabletop.target_card_count', {
                  count: holderContents(widgets, target).length,
                })}
              />
            </ListItemButton>
          ))}
        </List>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
      </DialogActions>
    </Dialog>
  );
};
