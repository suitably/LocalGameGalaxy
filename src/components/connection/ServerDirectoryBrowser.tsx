import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Typography,
  Box,
  IconButton,
} from '@mui/material';
import FolderIcon from '@mui/icons-material/FolderRounded';
import FolderOpenIcon from '@mui/icons-material/FolderOpenRounded';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpwardRounded';
import CloseIcon from '@mui/icons-material/CloseRounded';
import { ErrorState } from '../common/ErrorState';
import { ListSkeleton } from '../common/ListSkeleton';
import { melodiqFetch } from '../../lib/companion/melodiqFetch';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import type { BrowseResponse } from './serverConfigTypes';

export interface ServerDirectoryBrowserProps {
  open: boolean;
  onClose: () => void;
  onSelect: (selectedPath: string) => void;
  title?: string;
  initialPath?: string;
  disablePortal?: boolean;
}

interface BrowseListing {
  path: string;
  dirs: string[];
}

async function fetchDirectory(targetPath: string): Promise<BrowseListing> {
  const query = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
  const data = await melodiqFetch<BrowseResponse>(`/api/browse${query}`);
  if (data?.error) {
    throw new Error(data.error);
  }
  return {
    path: data.current || targetPath || '',
    dirs: Array.isArray(data.dirs) ? data.dirs : [],
  };
}

export const ServerDirectoryBrowser: React.FC<ServerDirectoryBrowserProps> = ({
  open,
  onClose,
  onSelect,
  title,
  initialPath,
  disablePortal,
}) => {
  const { t } = useTranslation();
  // The folder to list; opening the dialog (or a new initialPath) starts over at initialPath.
  const [target, setTarget] = useState(initialPath || '');
  const openedAt = open ? (initialPath ?? '') : null;
  const [prevOpenedAt, setPrevOpenedAt] = useState(openedAt);
  if (openedAt !== prevOpenedAt) {
    setPrevOpenedAt(openedAt);
    if (openedAt !== null) setTarget(openedAt);
  }

  const loadTarget = useMemo(() => (open ? () => fetchDirectory(target) : null), [open, target]);
  const listing = useAsyncResource<BrowseListing>(loadTarget, {
    path: initialPath || '',
    dirs: [],
  });
  const { loading, reload } = listing;
  const { path: currentPath, dirs } = listing.data;
  const error = listing.error
    ? listing.error instanceof Error
      ? listing.error.message
      : t('server.browser.error', 'Could not load directory contents.')
    : null;

  const loadDirectory = (path: string) => {
    if (path === target) void reload();
    else setTarget(path);
  };

  const handleNavigate = (dirName: string) => {
    const nextPath =
      dirName === '..' ? `${currentPath}/..` : `${currentPath.replace(/\/+$/, '')}/${dirName}`;
    loadDirectory(nextPath);
  };

  const handleConfirm = () => {
    if (currentPath) {
      onSelect(currentPath);
      onClose();
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth disablePortal={disablePortal}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <FolderOpenIcon color="primary" />
          <Typography variant="h6">
            {title || t('server.browser.title', 'Select Server Directory')}
          </Typography>
        </Box>
        <IconButton
          size="small"
          onClick={onClose}
          aria-label={t('server.browser.cancel', 'Cancel')}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers sx={{ minHeight: 320, maxHeight: 480 }}>
        <Box
          sx={{
            mb: 2,
            p: 1.5,
            bgcolor: 'action.hover',
            borderRadius: 2,
            display: 'flex',
            alignItems: 'center',
            gap: 1,
          }}
        >
          <Typography variant="caption" sx={{ fontWeight: 'bold', color: 'text.secondary' }}>
            {t('server.browser.current_path', 'Current Path')}:
          </Typography>
          <Typography
            variant="body2"
            sx={{ fontFamily: 'monospace', wordBreak: 'break-all', flex: 1 }}
          >
            {currentPath || '/'}
          </Typography>
        </Box>

        {loading ? (
          <ListSkeleton rows={5} rowHeight={36} />
        ) : error ? (
          <ErrorState message={error} onRetry={() => loadDirectory(currentPath)} />
        ) : (
          <List dense disablePadding>
            {dirs
              .filter((d) => d === '..')
              .map((d) => (
                <ListItemButton key={d} onClick={() => handleNavigate(d)}>
                  <ListItemIcon sx={{ minWidth: 36 }}>
                    <ArrowUpwardIcon color="secondary" fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary={t('server.browser.up', 'Parent Directory')} />
                </ListItemButton>
              ))}
            {dirs
              .filter((d) => d !== '..')
              .map((dirName) => (
                <ListItemButton key={dirName} onClick={() => handleNavigate(dirName)}>
                  <ListItemIcon sx={{ minWidth: 36 }}>
                    <FolderIcon color="primary" fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary={dirName} />
                </ListItemButton>
              ))}
            {dirs.length === 0 && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ py: 3, textAlign: 'center' }}
              >
                {t('server.browser.empty_folder', 'No subdirectories found in this folder.')}
              </Typography>
            )}
          </List>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, justifyContent: 'space-between' }}>
        <Button onClick={onClose} color="inherit">
          {t('server.browser.cancel', 'Cancel')}
        </Button>
        <Button onClick={handleConfirm} variant="contained" disabled={!currentPath || loading}>
          {t('server.browser.select_current', 'Select This Directory')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
