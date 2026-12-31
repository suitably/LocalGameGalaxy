import React from 'react';
import { Button, ListItem, ListItemButton, ListItemIcon, ListItemText } from '@mui/material';
import DevicesIcon from '@mui/icons-material/DevicesRounded';
import { useTranslation } from 'react-i18next';
import { useRemoteSeparation } from '../hooks/useRemoteSeparation';
import { remoteSeparationPercent } from '../logic/remoteSeparation';

interface RemoteSeparationEntryProps {
  songId: string;
  /** The stems arrived: read the songs again. */
  onDone: () => void;
}

/** "Separate vocals on <device>" in the song menu, its progress, or what is missing for it. */
export const RemoteSeparationEntry: React.FC<RemoteSeparationEntryProps> = ({ songId, onDone }) => {
  const { t } = useTranslation();
  const { view, finished, error, start, cancel } = useRemoteSeparation(songId, onDone);
  if (!view) return null;
  const icon = (
    <ListItemIcon>
      <DevicesIcon />
    </ListItemIcon>
  );

  if (finished) {
    return (
      <ListItem>
        {icon}
        <ListItemText
          primary={t('melodiq.remote_separation.title', { name: finished.hostName })}
          secondary={t('melodiq.remote_separation.state.done')}
        />
      </ListItem>
    );
  }

  if (view.kind === 'open') {
    const { task } = view;
    const percent = remoteSeparationPercent(task);
    const state = task.unreachable
      ? t('melodiq.remote_separation.unreachable')
      : t(`melodiq.remote_separation.state.${task.state}`);
    return (
      <ListItem sx={{ flexWrap: 'wrap' }}>
        {icon}
        <ListItemText
          primary={t('melodiq.remote_separation.title', { name: task.hostName })}
          secondary={error ?? (percent === null ? state : `${state} (${percent}%)`)}
          sx={{ flex: '1 1 10rem' }}
        />
        {task.state !== 'cancelling' && (
          <Button variant="text" onClick={() => void cancel()}>
            {t('common.cancel')}
          </Button>
        )}
      </ListItem>
    );
  }

  const failure =
    error ?? (view.failure && t('melodiq.remote_separation.failed', { reason: view.failure }));

  if (view.kind === 'missing') {
    const { host } = view;
    return (
      <ListItem>
        {icon}
        <ListItemText
          secondary={
            failure ||
            t(`melodiq.remote_separation.missing.${host?.reason ?? 'no_device'}`, {
              name: host?.name,
            })
          }
        />
      </ListItem>
    );
  }

  return (
    <>
      {view.hosts.map((host) => (
        <ListItemButton key={host.hostId} onClick={() => void start(host.hostId)}>
          {icon}
          <ListItemText
            primary={t('melodiq.remote_separation.title', { name: host.name })}
            secondary={failure || t('melodiq.remote_separation.desc')}
          />
        </ListItemButton>
      ))}
    </>
  );
};
