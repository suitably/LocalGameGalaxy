import React from 'react';
import { Box } from '@mui/material';
import { ServerAdminPanel } from '../../../components/connection/admin/ServerAdminPanel';
import { useServerStatus } from '../../../components/connection/hooks/useServerStatus';
import { ServerConnection } from '../../../components/connection/ServerConnection';
import type { SettingsHighlight } from '../../../lib/settingsRoutes';
import { useSettingsHighlight } from '../hooks/useSettingsHighlight';
import { CompanionPluginsSection } from './server/CompanionPluginsSection';
import { LibraryShareCard } from './server/LibraryShareCard';
import { ServerPairingCard } from './server/ServerPairingCard';
import { SignalingSettingsCard } from './server/SignalingSettingsCard';

interface ServerSettingsCategoryProps {
  highlight?: SettingsHighlight;
}

/**
 * Connectivity page: the server first, then what only works with it, then the network settings
 * nobody normally has to change (#1380).
 */
export const ServerSettingsCategory: React.FC<ServerSettingsCategoryProps> = ({ highlight }) => {
  const { status, recheck } = useServerStatus();
  const connected = status.kind === 'connected';
  // The sections of a server appear once it answered: scroll to a linked one only then.
  useSettingsHighlight(highlight, [connected]);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {/* Opened via the server's one-time pairing link */}
      <ServerPairingCard />
      <ServerConnection status={status} onRecheck={recheck} openSetup={highlight === 'setup'} />
      {connected && (
        <>
          <Box id="settings-section-companion" tabIndex={-1}>
            <CompanionPluginsSection
              autoFocusUsdb={highlight === 'usdb'}
              initialPluginId={status.songs === null ? 'tabletop' : 'melodiq'}
            />
          </Box>
          {/* The key routes belong to the Melodiq plugin; without it they answer 404. */}
          {status.songs !== null && (
            <Box id="settings-section-admin">
              <ServerAdminPanel />
            </Box>
          )}
          <LibraryShareCard highlighted={highlight === 'library-share'} />
        </>
      )}
      <SignalingSettingsCard defaultExpanded={highlight === 'signaling'} />
    </Box>
  );
};
