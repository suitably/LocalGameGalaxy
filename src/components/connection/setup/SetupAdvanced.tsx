import React from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Button,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/DownloadRounded';
import ExpandMoreIcon from '@mui/icons-material/ExpandMoreRounded';
import RefreshIcon from '@mui/icons-material/RefreshRounded';
import { useTranslation } from 'react-i18next';
import { CommandBox } from './CommandBox';

interface SetupAdvancedProps {
  token: string;
  onRegenerate: () => void;
  onDownloadConfig: () => void;
  /** Says how to connect to the computer the saved file is for. */
  savedForComputer: boolean;
}

/** The master token and a ready config.json, for people who configure the server by hand. */
export const SetupAdvanced: React.FC<SetupAdvancedProps> = ({
  token,
  onRegenerate,
  onDownloadConfig,
  savedForComputer,
}) => {
  const { t } = useTranslation();
  const regenerate = t('server.setup.token_regenerate');
  return (
    <Accordion
      disableGutters
      variant="outlined"
      sx={{
        '&, &:first-of-type, &:last-of-type': { borderRadius: 3 },
        bgcolor: 'transparent',
        '&::before': { display: 'none' },
      }}
      slotProps={{ transition: { unmountOnExit: true } }}
    >
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Typography variant="subtitle1">{t('server.setup.advanced.title')}</Typography>
      </AccordionSummary>
      <AccordionDetails sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Typography variant="body2" color="text.secondary">
          {t('server.setup.advanced.token')}
        </Typography>
        <CommandBox text={token}>
          <Tooltip title={regenerate}>
            <IconButton aria-label={regenerate} onClick={onRegenerate}>
              <RefreshIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </CommandBox>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {t('server.setup.advanced.config')}
        </Typography>
        <Button
          variant="outlined"
          startIcon={<DownloadIcon />}
          onClick={onDownloadConfig}
          sx={{ alignSelf: 'flex-start', minHeight: 48 }}
        >
          {t('server.setup.download_config')}
        </Button>
        {savedForComputer && (
          <Alert severity="info" role="status" sx={{ borderRadius: 3 }}>
            {t('server.setup.advanced.config_saved')}
          </Alert>
        )}
      </AccordionDetails>
    </Accordion>
  );
};
