import React from 'react';
import { IconButton } from '@mui/material';
import { useTranslation } from 'react-i18next';
import EditIcon from '@mui/icons-material/EditRounded';
import MicIcon from '@mui/icons-material/MicRounded';
import MicOffIcon from '@mui/icons-material/MicOffRounded';
import { useSingerActions } from '../hooks/useSingerActions';
import type { SongParticipantsApi } from '../hooks/useSongParticipants';
import type { SongTarget } from '../logic/songParticipants';
import { onHover } from '../../../lib/hover';

interface SingerActionsProps {
  target: SongTarget;
  songParticipants: SongParticipantsApi;
  /** Opens the singer dialog for this song. */
  onManage: () => void;
}

/** The two singer buttons every song shows alike: join/leave yourself and manage singers. */
export const SingerActions: React.FC<SingerActionsProps> = ({
  target,
  songParticipants,
  onManage,
}) => {
  const { t } = useTranslation();
  const { canToggleSelf, isSelfIn, toggleSelf, canEditOthers } = useSingerActions(
    target,
    songParticipants,
  );
  const manageLabel = t('melodiq.manage_participants');
  const selfLabel = isSelfIn ? t('melodiq.a11y.stop_singing') : t('melodiq.join_prompt.singer');
  return (
    <>
      {canToggleSelf && (
        <IconButton
          aria-label={selfLabel}
          title={selfLabel}
          size="small"
          onClick={(e) => {
            e.stopPropagation();
            toggleSelf();
          }}
          sx={{
            bgcolor: isSelfIn ? 'primary.main' : 'action.selected',
            color: isSelfIn ? 'primary.contrastText' : 'text.primary',
            ...onHover(
              { bgcolor: isSelfIn ? 'primary.dark' : 'action.focus' },
              { bgcolor: isSelfIn ? 'primary.main' : 'action.selected' },
            ),
          }}
        >
          {isSelfIn ? <MicIcon fontSize="small" /> : <MicOffIcon fontSize="small" />}
        </IconButton>
      )}
      {canEditOthers && (
        <IconButton
          aria-label={manageLabel}
          title={manageLabel}
          size="small"
          onClick={(e) => {
            e.stopPropagation();
            onManage();
          }}
          sx={{ color: 'text.secondary', ...onHover({ color: 'text.primary' }) }}
        >
          <EditIcon fontSize="small" />
        </IconButton>
      )}
    </>
  );
};
