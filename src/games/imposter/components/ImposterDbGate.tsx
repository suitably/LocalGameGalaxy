import React from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../components/common/EmptyState';
import { LoadingState } from '../../../components/common/LoadingState';
import type { ImposterDbStatus } from '../hooks/useImposterDb';

/** Shows the setup once the word database is there, otherwise the spinner or the error. */
export const ImposterDbGate: React.FC<{
  db: { status: ImposterDbStatus; retry: () => void };
  children: React.ReactNode;
}> = ({ db, children }) => {
  const { t } = useTranslation();
  if (db.status === 'ready') return <>{children}</>;
  if (db.status === 'loading') return <LoadingState />;
  return (
    <EmptyState
      message={t('games.imposter.db_error')}
      actionLabel={t('common.retry')}
      onAction={db.retry}
    />
  );
};
