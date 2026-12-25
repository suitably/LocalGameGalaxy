import React from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import { useTranslation } from 'react-i18next';

interface ActiveGameActionsProps {
  /** Actions without a handler are not shown. */
  onShare?: () => void;
  onEdit?: () => void;
  onHistory?: () => void;
  onResume: () => void;
  onDelete: () => void;
}

/** The buttons of one game in `ActiveGamesList`: below the names on phones, beside them otherwise. */
export const ActiveGameActions: React.FC<ActiveGameActionsProps> = ({
  onShare,
  onEdit,
  onHistory,
  onResume,
  onDelete,
}) => {
  const { t } = useTranslation();
  const actions = [
    {
      label: t('guessart.sharePlayerLinks'),
      onClick: onShare,
      color: 'default',
      icon: <ShareRoundedIcon fontSize="small" />,
    },
    {
      label: t('guessart.editGame'),
      onClick: onEdit,
      color: 'default',
      icon: <EditRoundedIcon fontSize="small" />,
    },
    {
      label: t('guessart.viewHistory'),
      onClick: onHistory,
      color: 'info',
      icon: <HistoryRoundedIcon fontSize="small" />,
    },
    {
      label: t('guessart.resumeGame'),
      onClick: onResume,
      color: 'primary',
      icon: <PlayArrowRoundedIcon />,
    },
    {
      label: t('common.delete'),
      onClick: onDelete,
      color: 'error',
      icon: <DeleteOutlineRoundedIcon fontSize="small" />,
    },
  ] as const;

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 0.5,
        ml: { sm: 1 },
      }}
    >
      {actions.map(
        ({ label, onClick, color, icon }) =>
          onClick && (
            <Tooltip key={label} title={label}>
              <IconButton color={color} onClick={onClick} aria-label={label}>
                {icon}
              </IconButton>
            </Tooltip>
          ),
      )}
    </Box>
  );
};
