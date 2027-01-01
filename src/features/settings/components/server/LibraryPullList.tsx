import React, { Fragment, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  LinearProgress,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  TextField,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../../components/common/EmptyState';
import { ErrorState } from '../../../../components/common/ErrorState';
import { LoadingState } from '../../../../components/common/LoadingState';
import type { PullItemState, PullRequest } from '../../../../lib/companion/libraryShareApi';
import {
  filterItems,
  formatBytes,
  itemKey,
  pullProgress,
} from '../../../../lib/companion/libraryShareLogic';
import { lyricsRequest } from '../../../../lib/companion/lyricsOfferLogic';
import { LyricsOfferDetails } from './LyricsOfferDetails';
import { LyricsOfferSummary } from './LyricsOfferSummary';
import { useLyricsOffers } from './useLyricsOffers';
import type { LibraryPullState } from './useLibraryPull';

const STATUS_COLOR = {
  pending: 'default',
  running: 'info',
  done: 'success',
  present: 'default',
  differs: 'warning',
  error: 'error',
  cancelled: 'warning',
} as const;

interface LibraryPullListProps {
  pull: LibraryPullState;
  /** Starts the copy (the card asks for the copyright note first). */
  onStart: () => void;
  /** Takes the other server's lyrics for songs that are here. */
  onTakeLyrics: (requests: PullRequest[]) => void;
}

/** The other server's items with checkboxes, the copy button and the job's progress. */
export const LibraryPullList: React.FC<LibraryPullListProps> = ({
  pull,
  onStart,
  onTakeLyrics,
}) => {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState('');
  const { status, items, list, selected, selection, busy } = pull;
  const lyrics = useLyricsOffers(status?.running === true);
  const offers = useMemo(() => new Map((lyrics?.offers ?? []).map((o) => [o.id, o])), [lyrics]);
  // songs with other lyrics first: in a large library nobody would find them
  const listed = useMemo(
    () =>
      filterItems(items, query).sort((a, b) => Number(offers.has(b.id)) - Number(offers.has(a.id))),
    [items, query, offers],
  );
  const jobByKey = useMemo(
    () => new Map<string, PullItemState>((status?.items ?? []).map((i) => [itemKey(i), i])),
    [status],
  );
  const progress = pullProgress(status?.items ?? []);
  const running = status?.running === true;
  const size = (bytes: number) => formatBytes(bytes, i18n.language);

  return (
    <Box>
      <Typography variant="subtitle1" fontWeight={700}>
        {t('server.library_share.take_title')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2, wordBreak: 'break-all' }}>
        {t('server.library_share.take_connected', { url: status?.source?.url ?? '' })}
      </Typography>

      {(running || progress.finished) && (
        <Box sx={{ mb: 2 }}>
          <LinearProgress
            variant="determinate"
            value={progress.percent}
            aria-label={t('server.library_share.progress')}
          />
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {t('server.library_share.summary', {
              copied: progress.counts.done,
              present: progress.counts.present,
              differs: progress.counts.differs,
              failed: progress.counts.error,
              open: progress.counts.pending + progress.counts.running + progress.counts.cancelled,
            })}
          </Typography>
        </Box>
      )}

      {list.status === 'failed' && (
        <ErrorState dense message={list.message} onRetry={() => void pull.reload()} />
      )}
      {items.length === 0 && list.status === 'loading' && <LoadingState dense />}
      {items.length === 0 && list.status === 'ready' && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t('server.library_share.empty')}
        </Alert>
      )}
      {items.length > 0 && (
        <>
          <LyricsOfferSummary state={lyrics} disabled={running || busy} onStart={onTakeLyrics} />
          <TextField
            size="small"
            fullWidth
            label={t('server.library_share.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            sx={{ mb: 1 }}
          />
          {listed.length === 0 && (
            <EmptyState dense message={t('common.nothingFoundFor', { query: query.trim() })} />
          )}
          <List dense sx={{ maxHeight: '22rem', overflowY: 'auto', mb: 2 }}>
            {listed.map((item) => {
              const key = itemKey(item);
              const job = jobByKey.get(key);
              const offer = item.kind === 'song' ? offers.get(item.id) : undefined;
              const name = item.creator ? `${item.creator} – ${item.title}` : item.title;
              return (
                <Fragment key={key}>
                  <ListItem
                    disablePadding
                    secondaryAction={
                      job ? (
                        <Chip
                          size="small"
                          color={STATUS_COLOR[job.status]}
                          label={t(`server.library_share.status.${job.status}`)}
                        />
                      ) : item.folderExists ? (
                        <Chip size="small" label={t('server.library_share.folder_exists')} />
                      ) : null
                    }
                  >
                    <ListItemButton onClick={() => pull.toggle(item)} disabled={running} dense>
                      <ListItemIcon sx={{ minWidth: 36 }}>
                        <Checkbox
                          edge="start"
                          size="small"
                          checked={selected.has(key)}
                          tabIndex={-1}
                          disableRipple
                        />
                      </ListItemIcon>
                      <ListItemText
                        primary={name}
                        secondary={
                          job?.error ??
                          (job?.differs?.length
                            ? t('server.library_share.differs_files', {
                                files: job.differs.join(', '),
                              })
                            : `${t(`server.library_share.kind.${item.kind}`)} · ${size(item.bytes)}`)
                        }
                        slotProps={{ secondary: { color: job?.error ? 'error' : undefined } }}
                        sx={{ pr: 10, overflowWrap: 'anywhere' }}
                      />
                    </ListItemButton>
                  </ListItem>
                  {offer && (
                    <LyricsOfferDetails
                      offer={offer}
                      name={name}
                      disabled={running || busy}
                      onTake={() => onTakeLyrics([lyricsRequest(offer)])}
                    />
                  )}
                </Fragment>
              );
            })}
          </List>
        </>
      )}

      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
        {running ? (
          <Button variant="outlined" onClick={pull.cancel}>
            {t('server.library_share.cancel_copy')}
          </Button>
        ) : (
          <>
            <Button
              variant="contained"
              onClick={onStart}
              disabled={busy || selection.items.length === 0}
            >
              {t('server.library_share.copy', {
                count: selection.items.length,
                size: size(selection.bytes),
              })}
            </Button>
            <Button
              variant="outlined"
              onClick={() => pull.toggleListed(listed)}
              disabled={listed.length === 0}
            >
              {t('server.library_share.toggle_all')}
            </Button>
          </>
        )}
        <Button variant="text" onClick={pull.disconnect} disabled={busy}>
          {t('server.library_share.disconnect')}
        </Button>
      </Box>
    </Box>
  );
};
