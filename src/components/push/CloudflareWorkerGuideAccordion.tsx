import React, { useCallback } from 'react';
import {
  alpha,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Box,
  Button,
  Typography,
} from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ContentCopyIcon from '@mui/icons-material/ContentCopyRounded';
import CloudQueueRoundedIcon from '@mui/icons-material/CloudQueueRounded';
import ExpandMoreIcon from '@mui/icons-material/ExpandMoreRounded';
import LaunchRoundedIcon from '@mui/icons-material/LaunchRounded';
import { useTranslation } from 'react-i18next';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard';

export const CloudflareWorkerGuideAccordion: React.FC = () => {
  const { t } = useTranslation();
  const { copied: copiedCommands, copy } = useCopyToClipboard();

  const workerDeployCommands = `# 1. ${t('settings.relay_step_folder')}
cd server/cloudflare-push-relay

# 2. ${t('settings.relay_step_keys')}
npx web-push generate-vapid-keys

# 3. ${t('settings.relay_step_secrets')}
npx wrangler secret put VAPID_PUBLIC_KEY --config wrangler.toml
npx wrangler secret put VAPID_PRIVATE_KEY --config wrangler.toml

# 4. ${t('settings.relay_step_storage')}
npx wrangler kv namespace create PUSH_KV --config wrangler.toml

# 5. ${t('settings.relay_step_deploy')}
npx wrangler deploy --config wrangler.toml`;

  const handleCopyCommands = useCallback(() => {
    void copy(workerDeployCommands);
  }, [copy, workerDeployCommands]);

  return (
    <Box sx={{ mt: 1 }}>
      <Accordion
        variant="outlined"
        sx={{
          bgcolor: (theme) => alpha(theme.palette.text.primary, 0.03),
          borderRadius: 2,
          '&:before': { display: 'none' },
        }}
      >
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <CloudQueueRoundedIcon color="primary" fontSize="small" />
            <Typography variant="body2" fontWeight={600}>
              {t('settings.relay_worker_guide_title')}
            </Typography>
          </Box>
        </AccordionSummary>
        <AccordionDetails sx={{ pt: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {t('settings.relay_worker_guide_desc')}
          </Typography>

          <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
            <Button
              variant="outlined"
              size="small"
              href="https://deploy.workers.cloudflare.com/?url=https://github.com/suitably/LocalGameGalaxy/tree/main/server/cloudflare-push-relay"
              target="_blank"
              rel="noopener noreferrer"
              startIcon={<LaunchRoundedIcon />}
              sx={{ textTransform: 'none', fontWeight: 700 }}
            >
              {t('settings.relay_1click_deploy')}
            </Button>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {t('settings.relay_1click_deploy_note')}
            </Typography>
          </Box>

          <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: '0.875rem' }}>
            {t('settings.relay_dashboard_note')}
          </Typography>

          <Typography variant="caption" sx={{ color: 'text.secondary', mt: 1 }}>
            {t('settings.relay_manual_title')}
          </Typography>
          <Box
            component="pre"
            sx={{
              p: 1.5,
              borderRadius: 2,
              bgcolor: (theme) => alpha(theme.palette.text.primary, 0.06),
              fontSize: '0.75rem',
              overflowX: 'auto',
              m: 0,
              color: 'text.primary',
            }}
          >
            {workerDeployCommands}
          </Box>
          <Button
            size="small"
            variant="outlined"
            startIcon={copiedCommands ? <CheckCircleRoundedIcon /> : <ContentCopyIcon />}
            onClick={handleCopyCommands}
            sx={{ textTransform: 'none', alignSelf: 'flex-start' }}
          >
            {copiedCommands ? t('settings.relay_worker_copied') : t('settings.relay_worker_copy')}
          </Button>
        </AccordionDetails>
      </Accordion>
    </Box>
  );
};
