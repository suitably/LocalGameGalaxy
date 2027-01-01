import React from 'react';
import { Box, Chip, List, ListItemButton, ListItemText, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useHostsOnNetwork } from './useHostsOnNetwork';

/** "Hosts on this network", above the address field: choosing one fills the address in. */
export const FoundHosts: React.FC<{ onPick: (address: string) => void }> = ({ onPick }) => {
  const { t } = useTranslation();
  const { network } = useHostsOnNetwork();
  if (!network?.available) return null;

  return (
    <Box sx={{ mb: 2 }}>
      <Typography variant="subtitle2">{t('server.library_share.found_title')}</Typography>
      <Typography variant="body2" color="text.secondary">
        {t(
          network.hosts.length
            ? 'server.library_share.found_desc'
            : 'server.library_share.found_none',
        )}
      </Typography>
      <List dense disablePadding>
        {network.hosts.map((host) => (
          <ListItemButton key={`${host.address} ${host.name}`} onClick={() => onPick(host.address)}>
            <ListItemText primary={host.name} secondary={host.address} />
            {host.paired && <Chip size="small" label={t('server.library_share.found_paired')} />}
          </ListItemButton>
        ))}
      </List>
    </Box>
  );
};
