import React from 'react';
import { IconButton } from '@mui/material';
import { useTranslation } from 'react-i18next';
import EditIcon from '@mui/icons-material/EditRounded';
import MicIcon from '@mui/icons-material/MicRounded';
import MicOffIcon from '@mui/icons-material/MicOffRounded';

interface SingerActionsProps {
  /** Phones: show the one-tap self toggle. */
  canToggleSelf: boolean;
  isSelfIn: boolean;
  onToggleSelf: () => void;
  /** Show the pencil that opens the singer dialog. */
  canEditOthers: boolean;
  onManage: () => void;
}

/** The two singer buttons every song shows alike: join/leave yourself and manage singers. */
export const SingerActions: React.FC<SingerActionsProps> = ({
  canToggleSelf,
  isSelfIn,
  onToggleSelf,
  canEditOthers,
  onManage,
}) => {
  const { t } = useTranslation();
  const manageLabel = t('melodiq.singers_manage');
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
            onToggleSelf();
          }}
          sx={{
            bgcolor: isSelfIn ? 'primary.main' : 'action.selected',
            color: isSelfIn ? 'primary.contrastText' : 'text.primary',
            '&:hover': { bgcolor: isSelfIn ? 'primary.dark' : 'action.focus' },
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
          sx={{ color: 'text.secondary', '&:hover': { color: 'text.primary' } }}
        >
          <EditIcon fontSize="small" />
        </IconButton>
      )}
    </>
  );
};
