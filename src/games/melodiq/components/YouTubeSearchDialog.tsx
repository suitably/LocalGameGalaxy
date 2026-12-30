import { companionErrorText } from '../../../lib/companion/companionErrorText';
import { YOUTUBE_LIMIT_MS } from '../../../lib/companion/companionRequest';
import React, { useCallback, useState } from 'react';
import { melodiqFetch } from '../api/melodiqFetch';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Box,
  Typography,
  List,
  ListItem,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Avatar,
  InputAdornment,
  IconButton,
  FormControlLabel,
  Checkbox,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import SearchIcon from '@mui/icons-material/SearchRounded';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import CheckCircleIcon from '@mui/icons-material/CheckCircleRounded';
import { EmptyState } from '../../../components/common/EmptyState';
import { ErrorState } from '../../../components/common/ErrorState';
import { ListSkeleton } from '../../../components/common/ListSkeleton';

interface YouTubeResult {
  id: string;
  title: string;
  duration: number;
  duration_string: string;
  uploader: string;
  url: string;
  thumbnail: string;
}

/** What a finished search found, with the words it looked for. */
interface SearchResult {
  query: string;
  videos: YouTubeResult[];
}

const isDirectUrl = (q: string) => q.startsWith('http://') || q.startsWith('https://');

interface YouTubeSearchDialogProps {
  open: boolean;
  onClose: () => void;
  initialQuery: string;
  onSelectUrl: (url: string, skipAudio: boolean) => void;
}

export const YouTubeSearchDialog: React.FC<YouTubeSearchDialogProps> = ({
  open,
  onClose,
  initialQuery,
  onSelectUrl,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState(initialQuery);
  // null: not searched yet
  const [found, setFound] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedUrl, setSelectedUrl] = useState<string>('');
  const [skipAudio, setSkipAudio] = useState<boolean>(false);

  // Reset the search form when the dialog opens or the initial query changes (adjusted during render).
  const [prevSource, setPrevSource] = useState({ open, initialQuery });
  if (prevSource.open !== open || prevSource.initialQuery !== initialQuery) {
    setPrevSource({ open, initialQuery });
    if (open) {
      setQuery(initialQuery);
      setFound(null);
      setSelectedUrl('');
      setError(null);
      // Auto search when opening with an initial query: URLs are selected directly,
      // anything else starts loading (the fetch itself runs in the effect below).
      if (isDirectUrl(initialQuery)) setSelectedUrl(initialQuery);
      else if (initialQuery.trim()) setLoading(true);
    }
  }

  const fetchResults = useCallback(
    (q: string) =>
      melodiqFetch<YouTubeResult[]>(`/api/youtube/search?q=${encodeURIComponent(q)}&limit=5`, {
        timeoutMs: YOUTUBE_LIMIT_MS,
      })
        .then((videos) => setFound({ query: q.trim(), videos }))
        .catch((err: unknown) => setError(companionErrorText(t, err)))
        .finally(() => setLoading(false)),
    [t],
  );

  const handleSearch = () => {
    if (!query.trim()) return;

    if (isDirectUrl(query)) {
      setSelectedUrl(query);
      setFound(null);
      return;
    }

    setLoading(true);
    setError(null);
    void fetchResults(query);
  };

  React.useEffect(() => {
    if (open && initialQuery.trim() && !isDirectUrl(initialQuery)) {
      void fetchResults(initialQuery);
    }
  }, [open, initialQuery, fetchResults]);

  const handleConfirm = () => {
    if (selectedUrl) {
      onSelectUrl(selectedUrl, skipAudio);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t('melodiq.youtube_dialog.title')}</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t('melodiq.youtube_dialog.description')}
        </Typography>

        <Box sx={{ display: 'flex', gap: 1, mb: 3 }}>
          <TextField
            fullWidth
            size="small"
            placeholder={t('melodiq.youtube_dialog.placeholder')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (e.target.value.startsWith('http')) {
                setSelectedUrl(e.target.value);
              }
            }}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            InputProps={{
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton
                    onClick={() => handleSearch()}
                    disabled={loading}
                    aria-label={t('melodiq.youtube_dialog.search')}
                  >
                    <SearchIcon />
                  </IconButton>
                </InputAdornment>
              ),
            }}
          />
        </Box>

        {loading ? (
          <ListSkeleton rows={4} rowHeight={45} />
        ) : error ? (
          <ErrorState dense message={error} onRetry={() => handleSearch()} />
        ) : found && found.videos.length > 0 ? (
          <List sx={{ width: '100%', bgcolor: 'background.paper', borderRadius: 2 }}>
            {found.videos.map((result) => (
              <ListItem key={result.id} disablePadding>
                <ListItemButton
                  selected={selectedUrl === result.url}
                  onClick={() => setSelectedUrl(result.url)}
                  sx={{ borderRadius: 2, mb: 0.5 }}
                >
                  <ListItemAvatar>
                    <Avatar
                      variant="rounded"
                      src={result.thumbnail}
                      sx={{ width: 80, height: 45, mr: 2 }}
                    >
                      <PlayArrowIcon />
                    </Avatar>
                  </ListItemAvatar>
                  <ListItemText
                    primary={result.title}
                    primaryTypographyProps={{ variant: 'subtitle2', noWrap: true }}
                    secondary={`${result.uploader} • ${result.duration_string}`}
                  />
                  {selectedUrl === result.url && <CheckCircleIcon color="primary" />}
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        ) : query.startsWith('http') ? (
          <Box sx={{ py: 2, textAlign: 'center' }}>
            <CheckCircleIcon color="success" sx={{ fontSize: 40, mb: 1 }} />
            <Typography variant="body1">{t('melodiq.youtube_dialog.valid_url')}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ wordBreak: 'break-all' }}>
              {selectedUrl}
            </Typography>
          </Box>
        ) : found ? (
          <EmptyState
            dense
            message={t('melodiq.youtube_dialog.no_results', { query: found.query })}
          />
        ) : null}

        <Box sx={{ mt: 2, display: 'flex', justifyContent: 'center' }}>
          <FormControlLabel
            control={
              <Checkbox
                checked={skipAudio}
                onChange={(e) => setSkipAudio(e.target.checked)}
                color="primary"
              />
            }
            label={t('melodiq.youtube_dialog.skip_audio')}
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit">
          {t('common.cancel')}
        </Button>
        <Button onClick={handleConfirm} variant="contained" color="primary" disabled={!selectedUrl}>
          {t('melodiq.youtube_dialog.confirm')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
