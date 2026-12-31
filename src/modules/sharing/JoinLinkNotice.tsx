/**
 * Feedback above a game's setup while a join link loads its game, or when it cannot be opened
 * [ID: MODULES-SHARING-JOIN-NOTICE]
 */
import React from 'react';
import { Alert, CircularProgress } from '@mui/material';

export type JoinLinkStatus = 'idle' | 'loading' | 'failed';

interface JoinLinkNoticeProps {
  status: JoinLinkStatus;
  failedText: string;
  /** Only for a game that loads something for its link. */
  loadingText?: string;
}

export const JoinLinkNotice: React.FC<JoinLinkNoticeProps> = ({
  status,
  failedText,
  loadingText,
}) => {
  if (status === 'idle') return null;
  const loading = status === 'loading';
  return (
    <Alert
      severity={loading ? 'info' : 'warning'}
      icon={loading ? <CircularProgress size={20} /> : undefined}
      role="status"
      sx={{ borderRadius: 2 }}
    >
      {loading ? loadingText : failedText}
    </Alert>
  );
};
