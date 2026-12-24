/**
 * "End game for everyone" in the lobby, for the host; asks first (#1374) [ID: COMP-PARTY-END-GAME]
 */
import React, { useState } from 'react';
import { Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';

interface EndGameButtonProps {
  /** The others in the game, named in the question. */
  others: string[];
  onEnd: () => void;
}

export const EndGameButton: React.FC<EndGameButtonProps> = ({ others, onEnd }) => {
  const { t, i18n } = useTranslation();
  const [asking, setAsking] = useState(false);
  const names = new Intl.ListFormat(i18n.language).format(others);

  return (
    <>
      <Button color="inherit" onClick={() => setAsking(true)} sx={{ minHeight: 44 }}>
        {t('party.endGameForEveryone')}
      </Button>
      <ConfirmDialog
        open={asking}
        title={t('party.confirmEndGameTitle')}
        message={names ? t('party.confirmEndGameNames', { names }) : t('party.confirmEndGameDesc')}
        confirmText={t('party.endGameBtn')}
        confirmColor="error"
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          onEnd();
        }}
      />
    </>
  );
};
