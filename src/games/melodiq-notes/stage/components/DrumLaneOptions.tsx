import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SettingSwitch } from '../../../../components/settings';
import { setJudgePercussion } from '../drumSettings';
import type { StageEngine } from '../engine/StageEngine';

/**
 * Drum lanes (#571): whether the percussion lane (tambourine, cowbell, clap …) is judged. Off by
 * default: it is shown and heard, but never scored. Only while a player on this screen drums.
 */
export function DrumLaneOptions({ engine }: { engine: StageEngine }) {
  const { t } = useTranslation();
  const k = (key: string) => t(`games.melodiq_notes.stage.${key}`);
  if (!engine.players.some((p) => !p.remoteId && p.instrument.view === 'drums')) return null;
  const on = engine.drumOptions.judgePercussion;
  return (
    <>
      <Box sx={{ mt: 2, maxWidth: '75ch' }}>
        <SettingSwitch
          checked={on}
          onChange={(v) => setJudgePercussion(engine, v)}
          label={k('judge_percussion')}
          description={k('judge_percussion_note')}
        />
      </Box>
    </>
  );
}
