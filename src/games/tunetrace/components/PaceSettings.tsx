/**
 * Play time of a song and time limit of a turn, in the setup [ID: GAME-TUNETRACE-PACE-SETTINGS]
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { SettingToggleGroup } from '../../../components/settings/SettingControls';
import { formatClock } from '../../../lib/utils/formatClock';
import { CLIPS, TURN_LIMITS, type Pace } from '../logic/pace';

interface PaceSettingsProps {
  pace: Pace;
  onPace: (pace: Pace) => void;
}

export const PaceSettings: React.FC<PaceSettingsProps> = ({ pace, onPace }) => {
  const { t } = useTranslation();
  const optionsOf = (values: readonly number[], off: string) =>
    values.map((value) => ({ value, label: value ? formatClock(value) : off }));
  return (
    <>
      <SettingToggleGroup
        title={t('games.tunetrace.pace.clip')}
        value={pace.clipSeconds}
        options={optionsOf(CLIPS, t('games.tunetrace.pace.whole_song'))}
        onChange={(clipSeconds) => onPace({ ...pace, clipSeconds })}
      />
      <SettingToggleGroup
        title={t('games.tunetrace.pace.limit')}
        value={pace.turnSeconds}
        options={optionsOf(TURN_LIMITS, t('games.tunetrace.pace.no_limit'))}
        onChange={(turnSeconds) => onPace({ ...pace, turnSeconds })}
        description={pace.turnSeconds ? t('games.tunetrace.pace.limit_hint') : undefined}
      />
    </>
  );
};
