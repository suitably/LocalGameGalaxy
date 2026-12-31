/**
 * Rules Dialog for Tabletop Games [ID: GAME-TABLETOP-RULES-DIALOG]
 */
import React from 'react';
import { Typography, Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { InfoDialog } from '../../../../components/common/InfoDialog';
import { sanitizeRulesHtml } from '../../logic/rulesHtml';

interface RulesDialogProps {
  open: boolean;
  onClose: () => void;
  ruleText?: string;
}

export const RulesDialog: React.FC<RulesDialogProps> = ({ open, onClose, ruleText }) => {
  const { t } = useTranslation();

  return (
    <InfoDialog
      open={open}
      onClose={onClose}
      title={t('games.tabletop.rulesDialogTitle')}
      maxWidth="md"
      fullScreenOnPhone
    >
      {ruleText ? (
        <Box
          sx={{
            color: 'text.primary',
            '& h1, & h2, & h3, & h4': {
              color: 'primary.text',
              mt: 2,
              mb: 1,
              fontWeight: 700,
            },
            '& h4:first-of-type': { mt: 0 },
            '& p': { mb: 1.5, lineHeight: 1.6 },
            '& ul, & ol': { pl: 3, mb: 1.5 },
            '& li': { mb: 0.5, lineHeight: 1.5 },
            '& a[href]': { color: 'primary.text' },
            '& strong': { color: 'text.primary' },
            '& table': { borderCollapse: 'collapse', width: '100%', mb: 2 },
            '& td, & th': { border: '1px solid', borderColor: 'divider', p: 1 },
            fontSize: '0.875rem',
            lineHeight: 1.6,
          }}
          dangerouslySetInnerHTML={{ __html: sanitizeRulesHtml(ruleText) }}
        />
      ) : (
        <Typography color="text.secondary">{t('games.tabletop.noRulesAvailable')}</Typography>
      )}
    </InfoDialog>
  );
};
