/**
 * The question before a running game ends for everyone; names the others [ID: COMP-PARTY-END-GAME-DIALOG]
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';

interface EndGameDialogProps {
  open: boolean;
  /** The others in the game. */
  others: string[];
  /** Said instead of the names when nobody else plays. */
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export const EndGameDialog: React.FC<EndGameDialogProps> = ({
  open,
  others,
  message,
  onCancel,
  onConfirm,
}) => {
  const { t, i18n } = useTranslation();
  const names = new Intl.ListFormat(i18n.language).format(others);

  return (
    <ConfirmDialog
      open={open}
      title={t('party.confirmEndGameTitle')}
      message={names ? t('party.confirmEndGameNames', { names }) : message}
      confirmText={t('party.endGameBtn')}
      confirmColor="error"
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
};
