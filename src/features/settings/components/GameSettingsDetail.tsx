import React, { useCallback, useState } from 'react';
import { GameSettingsSections } from '../../../components/settings/GameSettingsSections';
import type { GameDefinition } from '../../../lib/gameRegistry';
import { filterSectionsByAudience } from '../../../lib/gameSettingsTypes';
import { useSettingsHighlight } from '../hooks/useSettingsHighlight';

interface GameSettingsDetailProps {
  game: GameDefinition;
  /** Section id or highlight to scroll to; ignored when it does not exist. */
  focusId?: string;
}

/** A game's settings page: its host/all sections stacked as cards. Mount it with the game as `key`. */
export const GameSettingsDetail: React.FC<GameSettingsDetailProps> = ({ game, focusId }) => {
  const sections = filterSectionsByAudience(game.settings?.sections ?? [], 'host');
  const [ready, setReady] = useState<ReadonlySet<string>>(() => new Set());
  const onSectionReady = useCallback((id: string) => setReady((ids) => new Set(ids).add(id)), []);
  // Cards that load later would push the target away, so scroll when all have their content
  const allReady = sections.every(({ id }) => ready.has(id));
  useSettingsHighlight(allReady ? focusId : undefined);
  return (
    <GameSettingsSections sections={sections} audience="host" onSectionReady={onSectionReady} />
  );
};
