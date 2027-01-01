import React from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SettingToggleGroup } from '../settings/SettingControls';
import { HostOptionCards } from './setup/HostOptionCards';
import type { HostVariant } from './setup/hostOptions';
import { ReplaceConnectionDialog } from './setup/ReplaceConnectionDialog';
import { SetupAdvanced } from './setup/SetupAdvanced';
import { SetupDockerSteps } from './setup/SetupDockerSteps';
import { SetupGuideSteps } from './setup/SetupGuideSteps';
import { SetupScanBanner } from './setup/SetupScanBanner';
import { SetupTerminalSteps } from './setup/SetupTerminalSteps';
import { useHostChoice } from './setup/useHostChoice';
import { useServerAutoDetect } from './setup/useServerAutoDetect';

const Steps: React.FC<{ variant: HostVariant; token: string }> = ({ variant, token }) => {
  switch (variant.kind) {
    case 'guide':
      return <SetupGuideSteps variant={variant} />;
    case 'docker':
      return <SetupDockerSteps token={token} />;
    case 'terminal':
      return <SetupTerminalSteps token={token} />;
  }
};

/**
 * "Where should your games run?" [ID: COMP-SERVER-SETUP]: the app on the device in hand first, a
 * computer next, a permanent server last; each with the same three steps. Content of
 * `ServerSetupDialog`, whose title asks the question.
 */
export const ServerSetupWizard: React.FC = () => {
  const { t } = useTranslation();
  const choice = useHostChoice();
  const server = useServerAutoDetect(choice.canHostHere);
  const { option, variant } = choice;
  const roomsOnly = variant.kind === 'guide' && variant.roomsOnly;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Typography variant="body2" color="text.secondary">
        {t('server.setup.subtitle')}
      </Typography>
      <HostOptionCards
        value={option}
        recommended={choice.recommended}
        onChange={choice.setOption}
      />
      <Box sx={{ mt: -2 }}>
        <SettingToggleGroup
          ariaLabel={t(
            option === 'always_on' ? 'server.setup.pick_tool' : 'server.setup.pick_platform',
          )}
          value={variant.id}
          options={choice.variants.map(({ id, name }) => ({
            value: id,
            label: 'text' in name ? name.text : t(`server.setup.names.${name.key}`),
          }))}
          onChange={choice.pickVariant}
        />
      </Box>
      {roomsOnly && (
        <Alert severity="info" sx={{ borderRadius: 3 }}>
          {t('server.setup.rooms_only.text')}
          <Button
            variant="outlined"
            color="inherit"
            onClick={() => choice.setOption('computer')}
            sx={{ display: 'flex', mt: 1.5, minHeight: 48 }}
          >
            {t('server.setup.rooms_only.use_computer')}
          </Button>
        </Alert>
      )}
      <Steps variant={variant} token={server.token} />
      {!roomsOnly && (
        <Typography variant="body2" color="text.secondary">
          {t('server.setup.other_device')}
        </Typography>
      )}
      {!roomsOnly && choice.canHostHere && (
        <SetupScanBanner
          scanStatus={server.scanStatus}
          songCount={server.songCount}
          onRescan={server.checkLocalhost}
          onConnect={server.autoConnect}
        />
      )}
      {option === 'always_on' && (
        <SetupAdvanced
          token={server.token}
          onRegenerate={server.regenerateToken}
          onDownloadConfig={server.downloadConfigFile}
          savedForComputer={server.savedForComputer}
        />
      )}
      <ReplaceConnectionDialog guard={server.replace} />
    </Box>
  );
};
