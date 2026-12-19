import React from 'react';
import { List, ListItem, ListItemIcon, ListItemText } from '@mui/material';
import { useTranslation } from 'react-i18next';
import InfoOutlinedIcon from '@mui/icons-material/InfoRounded';
import CircleIcon from '@mui/icons-material/CircleRounded';
import { InfoDialog } from '../../../components/common/InfoDialog';

interface GameInfoDialogProps {
  open: boolean;
  onClose: () => void;
}

export const GameInfoDialog: React.FC<GameInfoDialogProps> = ({ open, onClose }) => {
  const { t } = useTranslation();

  // Get the rules array from translations
  const rules = t('games.imposter.info.rules', { returnObjects: true }) as string[];

  return (
    <InfoDialog
      open={open}
      onClose={onClose}
      title={t('games.imposter.info.title', 'How to play')}
      icon={<InfoOutlinedIcon color="primary" />}
    >
      <List sx={{ py: 0 }}>
        {Array.isArray(rules)
          ? rules.map((rule, idx) => (
              <ListItem key={idx} alignItems="flex-start" sx={{ px: 0, py: 1 }}>
                <ListItemIcon sx={{ minWidth: 28, mt: 0.5 }}>
                  <CircleIcon sx={{ fontSize: 8, color: 'primary.text' }} />
                </ListItemIcon>
                <ListItemText
                  primary={rule}
                  primaryTypographyProps={{
                    variant: 'body1',
                    color: 'text.primary',
                    lineHeight: 1.6,
                  }}
                />
              </ListItem>
            ))
          : null}
      </List>
    </InfoDialog>
  );
};
