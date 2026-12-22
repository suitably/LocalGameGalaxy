import { STORAGE_KEYS } from '../../../lib/storage';
import { createStoredFlag } from '../../../lib/storedScalar';
import type { StageEngine } from './engine/StageEngine';

const storedJudgePercussion = createStoredFlag(STORAGE_KEYS.MELODIQ_NOTES_JUDGE_PERCUSSION);

/** The stage's stored drum lane options (percussion judged or display-only, #571). */
export function loadDrumOptions<E extends StageEngine>(engine: E): E {
  const judgePercussion = storedJudgePercussion.get();
  engine.drumOptions = { ...engine.drumOptions, judgePercussion };
  return engine;
}

/** Judges the percussion lane from now on (or makes it display-only again) and remembers it. */
export function setJudgePercussion(engine: StageEngine, on: boolean) {
  storedJudgePercussion.set(on);
  if (on === engine.drumOptions.judgePercussion) return;
  engine.drumOptions = { ...engine.drumOptions, judgePercussion: on };
  engine.reset(); // a new chart: the round starts over
}
