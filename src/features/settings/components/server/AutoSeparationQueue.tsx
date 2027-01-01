import React from 'react';
import { Button, List, ListItem, ListItemText, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { AutoSeparationItem } from '../../../../lib/companion/autoSeparationApi';

/** A backlog can hold a whole library: the list shows its start. */
const SHOWN = 30;

interface AutoSeparationQueueProps {
  items: AutoSeparationItem[];
  busy: boolean;
  onRemove: (songId: string) => void;
  onRetry: (songId: string) => void;
}

/** The songs of the queue: the running one, the waiting ones, then what failed and why. */
export const AutoSeparationQueue: React.FC<AutoSeparationQueueProps> = (props) => {
  const { items, busy, onRemove, onRetry } = props;
  const { t } = useTranslation();
  const failed = items.filter((item) => item.state === 'failed');
  const open = items.filter((item) => item.state !== 'failed');
  const shown = [...open.slice(0, SHOWN), ...failed.slice(0, SHOWN)];
  const more = items.length - shown.length;
  if (items.length === 0) return null;

  return (
    <>
      <List dense disablePadding>
        {shown.map((item) => (
          <ListItem key={item.songId} disableGutters sx={{ flexWrap: 'wrap', columnGap: 1 }}>
            <ListItemText
              primary={`${item.artist} - ${item.title}`}
              secondary={
                item.state === 'failed'
                  ? t('server.library_share.auto.failed', { reason: item.error })
                  : t(`server.library_share.auto.${item.state}`)
              }
              sx={{ flex: '1 1 12rem', overflowWrap: 'anywhere' }}
            />
            {item.state === 'failed' && (
              <Button variant="outlined" disabled={busy} onClick={() => onRetry(item.songId)}>
                {t('server.library_share.auto.retry')}
              </Button>
            )}
            <Button variant="text" disabled={busy} onClick={() => onRemove(item.songId)}>
              {t('server.library_share.auto.remove')}
            </Button>
          </ListItem>
        ))}
      </List>
      {more > 0 && (
        <Typography variant="body2" color="text.secondary">
          {t('server.library_share.auto.more', { count: more })}
        </Typography>
      )}
    </>
  );
};
