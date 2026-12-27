import React from 'react';
import { Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import type { GameSettingsSectionDefinition } from '../../lib/gameSettingsTypes';
import { GameSettingsSections } from './GameSettingsSections';
import type { GameSettingsViewer } from '../../lib/gameSettingsTypes';
import { returnRoute } from '../../lib/hashRoute';
import { useIsDesktop } from '../../hooks/useBreakpoint';
import { SheetFrame } from '../common/SheetFrame';

export interface GameSettingsSheetProps {
  open: boolean;
  onClose: () => void;
  /** Translation key of the game title. */
  titleKey: string;
  sections: readonly GameSettingsSectionDefinition[];
  audience?: GameSettingsViewer;
}

/** In-game settings: full-screen dialog on phones, right drawer from `md`. Closes on Android back (Modal). */
export const GameSettingsSheet: React.FC<GameSettingsSheetProps> = ({
  open,
  onClose,
  titleKey,
  sections,
  audience = 'host',
}) => {
  const { t } = useTranslation();
  const isDesktop = useIsDesktop();
  const navigate = useNavigate();
  const location = useLocation();

  const openAppSettings = () => {
    const from = returnRoute(location);
    onClose();
    navigate('/settings', { state: { from } });
  };

  return (
    <SheetFrame
      anchor={isDesktop ? 'right' : 'fullScreen'}
      open={open}
      onClose={onClose}
      title={t('settings.game_sheet_title', { game: t(titleKey) })}
      // Modal layer like the phone Dialog, so in-game bars (e.g. Melodiq's mini player) never cover it.
      aboveBars
      footer={
        <Button onClick={openAppSettings} fullWidth>
          {t('settings.app_settings_link')}
        </Button>
      }
    >
      <GameSettingsSections sections={sections} audience={audience} />
    </SheetFrame>
  );
};
