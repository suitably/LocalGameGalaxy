/**
 * Error line of the stage's dialogs and panels [ID: GAME-MELODIQ-NOTES-ERROR-ALERT]
 */
import { Alert, type AlertProps } from '@mui/material';
import { useTranslation } from 'react-i18next';

interface ErrorAlertProps extends Omit<AlertProps, 'severity' | 'children'> {
  /** The failure's own message; nothing is rendered without one. */
  error: string | null | undefined;
  /** Sentence under `games.melodiq_notes.stage` that wraps the message. */
  messageKey?: 'action_error' | 'load_error';
}

export function ErrorAlert({ error, messageKey = 'action_error', ...alert }: ErrorAlertProps) {
  const { t } = useTranslation();
  if (!error) return null;
  return (
    <Alert severity="error" {...alert}>
      {t(`games.melodiq_notes.stage.${messageKey}`, { error })}
    </Alert>
  );
}
