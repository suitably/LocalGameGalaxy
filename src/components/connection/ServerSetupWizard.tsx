import React, { useState } from 'react';
import {
  Box,
  Paper,
  Typography,
  Tabs,
  Tab,
  IconButton,
  Tooltip,
  Collapse,
  Divider,
} from '@mui/material';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHighRounded';
import RefreshIcon from '@mui/icons-material/RefreshRounded';
import DesktopWindowsIcon from '@mui/icons-material/DesktopWindowsRounded';
import StorageIcon from '@mui/icons-material/StorageRounded';
import CloudQueueIcon from '@mui/icons-material/CloudQueueRounded';
import TerminalIcon from '@mui/icons-material/TerminalRounded';
import ExpandMoreIcon from '@mui/icons-material/ExpandMoreRounded';
import ExpandLessIcon from '@mui/icons-material/ExpandLessRounded';
import { useTranslation } from 'react-i18next';
import { ReplaceConnectionDialog } from './setup/ReplaceConnectionDialog';
import { SetupScanBanner } from './setup/SetupScanBanner';
import { useServerAutoDetect } from './setup/useServerAutoDetect';
import { SetupBinaryTab } from './setup/SetupBinaryTab';
import { SetupDockerTab } from './setup/SetupDockerTab';
import { SetupCloudflareTab } from './setup/SetupCloudflareTab';
import { SetupOneLinerTab } from './setup/SetupOneLinerTab';
import { setupCodeSx } from './setup/setupCodeSx';
import { settingsCardSx } from '../settings/settingsStyles';

type WizardTab = 'binary' | 'docker' | 'cloudflare' | 'terminal';

export interface ServerSetupWizardProps {
  isDialog?: boolean;
}

export const ServerSetupWizard: React.FC<ServerSetupWizardProps> = ({ isDialog = false }) => {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<WizardTab>('binary');

  const {
    os,
    token,
    regenerateToken,
    scanStatus,
    songCount,
    checkLocalhost,
    autoConnect,
    downloadConfigFile,
    replace,
  } = useServerAutoDetect();

  return (
    <Paper
      elevation={isDialog ? 0 : 1}
      sx={{
        ...(isDialog
          ? { bgcolor: 'transparent', boxShadow: 'none', border: 'none', p: 0 }
          : settingsCardSx),
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Header (the dialog brings its own title, so a second one would look like a second popup) */}
      {isDialog ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t('server.setup.subtitle')}
        </Typography>
      ) : (
        <Box
          sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <AutoFixHighIcon color="primary" sx={{ fontSize: 32 }} />
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                {t('server.setup.title')}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {t('server.setup.subtitle')}
              </Typography>
            </Box>
          </Box>
          <IconButton
            onClick={() => setExpanded((v) => !v)}
            size="small"
            sx={{ color: 'text.secondary' }}
            aria-expanded={expanded}
            aria-label={
              expanded ? t('server.setup.collapse_hide') : t('server.setup.collapse_show')
            }
          >
            {expanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          </IconButton>
        </Box>
      )}

      <SetupScanBanner
        scanStatus={scanStatus}
        songCount={songCount}
        onRescan={checkLocalhost}
        onConnect={autoConnect}
      />

      <Collapse in={isDialog || expanded}>
        {/* Master Token Preview Bar */}
        <Box sx={{ ...setupCodeSx, mb: 2.5, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="caption" color="text.secondary" component="div">
              {t('server.setup.token_notice')}
            </Typography>
            {token}
          </Box>
          <Tooltip title={t('server.setup.token_regenerate')}>
            <IconButton
              size="small"
              aria-label={t('server.setup.token_regenerate')}
              onClick={regenerateToken}
              sx={{ color: 'text.secondary' }}
            >
              <RefreshIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>

        {/* Tabs */}
        <Tabs
          value={activeTab}
          onChange={(_e, v) => setActiveTab(v)}
          variant="scrollable"
          scrollButtons="auto"
          textColor="primary"
          indicatorColor="primary"
          sx={{
            mb: 2.5,
            borderBottom: 1,
            borderColor: 'divider',
            '.MuiTab-root': { textTransform: 'none', fontWeight: 'bold', fontSize: '0.95rem' },
          }}
        >
          <Tab
            icon={<DesktopWindowsIcon fontSize="small" />}
            iconPosition="start"
            label={t('server.setup.tabs.binary')}
            value="binary"
          />
          <Tab
            icon={<StorageIcon fontSize="small" />}
            iconPosition="start"
            label={t('server.setup.tabs.docker')}
            value="docker"
          />
          <Tab
            icon={<CloudQueueIcon fontSize="small" />}
            iconPosition="start"
            label={t('server.setup.tabs.cloudflare')}
            value="cloudflare"
          />
          <Tab
            icon={<TerminalIcon fontSize="small" />}
            iconPosition="start"
            label={t('server.setup.tabs.terminal')}
            value="terminal"
          />
        </Tabs>

        <Divider sx={{ mb: 2 }} />

        {/* Tab Contents */}
        {activeTab === 'binary' && (
          <SetupBinaryTab os={os} downloadConfigFile={downloadConfigFile} />
        )}
        {activeTab === 'docker' && <SetupDockerTab token={token} />}
        {activeTab === 'cloudflare' && <SetupCloudflareTab />}
        {activeTab === 'terminal' && <SetupOneLinerTab token={token} />}
      </Collapse>
      <ReplaceConnectionDialog guard={replace} />
    </Paper>
  );
};
