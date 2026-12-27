import React from 'react';
import { ListItemButton, ListItemIcon, ListItemText } from '@mui/material';
import SyncIcon from '@mui/icons-material/SyncRounded';
import MicIcon from '@mui/icons-material/MicRounded';
import { useTranslation } from 'react-i18next';
import type { SeparationFailure } from '../logic/separationFailure';
import { separationFailureText } from './separationFailureText';

export interface SongAiMenuEntriesProps {
  hasVocals: boolean;
  isSeparating: boolean;
  isSyncing: boolean;
  canSync: boolean;
  separationProgress: number;
  /** The last separation failed (#944): the entry offers a retry and says why. */
  separationFailure: SeparationFailure | null;
  /** None hides the entry: the server key may not replace stems or lyrics timing (#2232). */
  onSeparateVocals?: () => void;
  onFullSync?: () => void;
}

/** The AI jobs of the song action menu: separate the vocals, align the lyrics. */
export const SongAiMenuEntries: React.FC<SongAiMenuEntriesProps> = (props) => {
  const { t } = useTranslation();
  const { hasVocals, isSeparating, isSyncing, canSync, onSeparateVocals, onFullSync } = props;
  const failure = props.separationFailure;

  const separateHint = isSeparating
    ? `${t('melodiq.vocal_separation_running')} (${props.separationProgress}%)`
    : failure
      ? separationFailureText(t, failure)
      : hasVocals
        ? t('melodiq.vocals_already_separated')
        : t('melodiq.separate_vocals_desc');

  const syncHint = isSeparating
    ? t('melodiq.vocal_separation_running')
    : isSyncing
      ? t('melodiq.sync_in_progress')
      : !hasVocals
        ? t('melodiq.vocals_required_desc')
        : t('melodiq.full_sync_desc');

  return (
    <>
      {onSeparateVocals && (
        <ListItemButton onClick={onSeparateVocals} disabled={isSeparating || isSyncing}>
          <ListItemIcon>
            <MicIcon color={failure ? 'error' : hasVocals ? 'action' : 'primary'} />
          </ListItemIcon>
          <ListItemText
            primary={
              failure ? t('melodiq.separation_retry_title') : t('melodiq.separate_vocals_title')
            }
            secondary={separateHint}
          />
        </ListItemButton>
      )}
      {onFullSync && (
        <ListItemButton onClick={onFullSync} disabled={!canSync}>
          <ListItemIcon>
            <SyncIcon color={canSync ? 'inherit' : 'disabled'} />
          </ListItemIcon>
          <ListItemText primary={t('melodiq.full_sync_title')} secondary={syncHint} />
        </ListItemButton>
      )}
    </>
  );
};
