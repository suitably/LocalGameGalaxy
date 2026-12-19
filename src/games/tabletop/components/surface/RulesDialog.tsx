/**
 * Rules Dialog for Tabletop Games [ID: GAME-TABLETOP-RULES-DIALOG]
 */
import React from 'react';
import { Typography, Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { InfoDialog } from '../../../../components/common/InfoDialog';
import DOMPurify from 'dompurify';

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
      title={t('games.tabletop.rulesDialogTitle', 'Spielregeln')}
      maxWidth="md"
      fullScreenOnPhone
    >
      {ruleText ? (
        <Box
          sx={{
            color: 'text.primary',
            '& h1, & h2, & h3, & h4': {
              color: 'primary.light',
              mt: 2,
              mb: 1,
              fontWeight: 700,
            },
            '& h4:first-of-type': { mt: 0 },
            '& p': { mb: 1.5, lineHeight: 1.6 },
            '& ul, & ol': { pl: 3, mb: 1.5 },
            '& li': { mb: 0.5, lineHeight: 1.5 },
            '& strong': { color: 'text.primary' },
            '& table': { borderCollapse: 'collapse', width: '100%', mb: 2 },
            '& td, & th': { border: '1px solid', borderColor: 'divider', p: 1 },
            fontSize: '0.95rem',
            lineHeight: 1.6,
          }}
          dangerouslySetInnerHTML={{
            __html: DOMPurify.sanitize(ruleText, {
              ALLOWED_TAGS: [
                'h1',
                'h2',
                'h3',
                'h4',
                'h5',
                'h6',
                'p',
                'br',
                'hr',
                'ul',
                'ol',
                'li',
                'strong',
                'em',
                'b',
                'i',
                'u',
                's',
                'table',
                'thead',
                'tbody',
                'tr',
                'th',
                'td',
                'a',
                'span',
                'blockquote',
                'code',
                'pre',
              ],
              ALLOWED_ATTR: ['href', 'target', 'rel', 'class', 'style'],
            }),
          }}
        />
      ) : (
        <Typography color="text.secondary">
          {t('games.tabletop.noRulesAvailable', 'Keine Regeln für dieses Spiel verfügbar.')}
        </Typography>
      )}
    </InfoDialog>
  );
};
