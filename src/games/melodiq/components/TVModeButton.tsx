import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  IconButton,
  Tooltip,
  Badge,
  Menu,
  MenuItem,
  ListItemIcon,
  ListItemText,
} from '@mui/material';
import TvIcon from '@mui/icons-material/TvRounded';
import OpenInNewIcon from '@mui/icons-material/OpenInNewRounded';
import CancelIcon from '@mui/icons-material/CancelRounded';
import QrCodeIcon from '@mui/icons-material/QrCode2Rounded';
import { ShowOnTvDialog } from '../../../components/common/ShowOnTvDialog';

interface TVModeButtonProps {
  isTVConnected: boolean;
  onOpenTV: () => void;
  onDisconnect: () => void;
  /** Route a TV opens to join this party over the network (`logic/tvScreen.ts`); null without a party. */
  screenRoute: string | null;
}

export const TVModeButton: React.FC<TVModeButtonProps> = ({
  isTVConnected,
  onOpenTV,
  onDisconnect,
  screenRoute,
}) => {
  const { t } = useTranslation();
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);
  const [showOnTvOpen, setShowOnTvOpen] = React.useState(false);

  const handleClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleWindow = () => {
    onOpenTV();
    handleClose();
  };

  const handleShowOnTv = () => {
    setShowOnTvOpen(true);
    handleClose();
  };

  const handleDisconnect = () => {
    onDisconnect();
    handleClose();
  };

  return (
    <>
      <Tooltip
        title={
          isTVConnected ? t('melodiq.tv_menu.connected') : t('melodiq.tv_menu.open_window_tooltip')
        }
      >
        <IconButton
          color="inherit"
          onClick={handleClick}
          aria-label={t('melodiq.tv_menu.open_window_tooltip')}
        >
          <Badge color="success" variant="dot" invisible={!isTVConnected}>
            <TvIcon />
          </Badge>
        </IconButton>
      </Tooltip>

      <Menu anchorEl={anchorEl} open={open} onClose={handleClose}>
        {!isTVConnected && (
          <MenuItem onClick={handleWindow}>
            <ListItemIcon>
              <OpenInNewIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>{t('melodiq.tv_menu.open_window')}</ListItemText>
          </MenuItem>
        )}
        {screenRoute && (
          <MenuItem onClick={handleShowOnTv}>
            <ListItemIcon>
              <QrCodeIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>{t('melodiq.tv_menu.show_on_tv')}</ListItemText>
          </MenuItem>
        )}
        {isTVConnected && (
          <MenuItem onClick={handleDisconnect}>
            <ListItemIcon>
              <CancelIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>{t('melodiq.tv_menu.disconnect')}</ListItemText>
          </MenuItem>
        )}
      </Menu>
      {screenRoute && (
        <ShowOnTvDialog
          open={showOnTvOpen}
          onClose={() => setShowOnTvOpen(false)}
          screenRoute={screenRoute}
          otherDeviceText={t('melodiq.tv_menu.screen_other_device')}
          androidHintText={t('melodiq.tv_menu.screen_android_hint')}
        />
      )}
    </>
  );
};
