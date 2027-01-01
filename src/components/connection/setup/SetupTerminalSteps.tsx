import React, { useState } from 'react';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SettingToggleGroup } from '../../settings/SettingControls';
import { CommandBox } from './CommandBox';
import { SetupSteps, type ToolStepsProps } from './SetupSteps';

type Shell = 'bash' | 'powershell';

const SCRIPTS =
  'https://raw.githubusercontent.com/suitably/LocalGameGalaxy/main/server/release-scripts';

const COMMANDS: Record<Shell, (token: string) => string> = {
  bash: (token) => `curl -fsSL ${SCRIPTS}/quick-install.sh | TOKEN="${token}" bash`,
  powershell: (token) => `$env:TOKEN="${token}"; iwr -useb ${SCRIPTS}/quick-install.ps1 | iex`,
};

/** One command that downloads, configures and starts the server. */
export const SetupTerminalSteps: React.FC<ToolStepsProps> = ({ token, keepToken }) => {
  const { t } = useTranslation();
  const [shell, setShell] = useState<Shell>('bash');
  return (
    <SetupSteps
      get={{
        text: t('server.setup.terminal.get'),
        content: (
          <Box sx={{ mt: -2 }}>
            <SettingToggleGroup
              ariaLabel={t('server.setup.pick_platform')}
              value={shell}
              options={[
                { value: 'bash', label: 'Linux / macOS' },
                { value: 'powershell', label: 'Windows' },
              ]}
              onChange={setShell}
            />
          </Box>
        ),
      }}
      start={{
        text: t('server.setup.terminal.start'),
        content: <CommandBox text={COMMANDS[shell](token)} onCopied={keepToken} />,
      }}
      pair={{
        text: keepToken
          ? t('server.setup.pair_elsewhere', { port: 3000 })
          : t('server.setup.terminal.pair'),
      }}
    />
  );
};
