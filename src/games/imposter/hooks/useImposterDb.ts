/**
 * Readiness of the Imposter word database [ID: GAME-IMPOSTER-DB-STATE]
 */
import { useCallback, useEffect, useState } from 'react';
import { seedImposterDatabase } from '../logic/dbSeeder';

export type ImposterDbStatus = 'loading' | 'ready' | 'error';

/** Seeds the database when `enabled` (a room's guests never read it) and offers a retry. */
export function useImposterDb(enabled = true) {
  const [status, setStatus] = useState<ImposterDbStatus>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    seedImposterDatabase().then(
      () => setStatus('ready'),
      () => setStatus('error'),
    );
  }, [enabled, attempt]);

  const retry = useCallback(() => {
    setStatus('loading');
    setAttempt((n) => n + 1);
  }, []);

  return { status, retry };
}
