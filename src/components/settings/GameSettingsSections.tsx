import React, { Suspense } from 'react';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import {
  filterSectionsByAudience,
  type GameSettingsSectionDefinition,
  type GameSettingsViewer,
} from '../../lib/gameSettingsTypes';
import { SettingsSection } from './SettingsSection';
import { LoadingState } from '../common/LoadingState';

interface GameSettingsSectionsProps {
  sections: readonly GameSettingsSectionDefinition[];
  audience?: GameSettingsViewer;
}

/** A game's settings sections stacked as cards (shared by the settings page and the in-game sheet). */
export const GameSettingsSections: React.FC<GameSettingsSectionsProps> = ({
  sections,
  audience = 'host',
}) => {
  const { t } = useTranslation();
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {filterSectionsByAudience(sections, audience).map(
        ({ id, titleKey, descriptionKey, icon, component: Section }) => (
          <SettingsSection
            key={id}
            id={id}
            title={t(titleKey)}
            description={descriptionKey && t(descriptionKey)}
            icon={icon}
          >
            <Suspense fallback={<LoadingState size={24} dense />}>
              <Section />
            </Suspense>
          </SettingsSection>
        ),
      )}
    </Box>
  );
};
