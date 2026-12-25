/**
 * "End game for everyone" in the lobby, for the host; asks first (#1374) [ID: COMP-PARTY-END-GAME]
 */
import React, { useState } from 'react';
import { Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { EndGameDialog } from './EndGameDialog';

interface EndGameButtonProps {
  /** The others in the game, named in the question. */
  others: string[];
  onEnd: () => void;
}

export const EndGameButton: React.FC<EndGameButtonProps> = ({ others, onEnd }) => {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);

  return (
    <>
      <Button color="inherit" onClick={() => setAsking(true)} sx={{ minHeight: 44 }}>
        {t('party.endGameForEveryone')}
      </Button>
      <EndGameDialog
        open={asking}
        others={others}
        message={t('party.confirmEndGameDesc')}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          onEnd();
        }}
      />
    </>
  );
};
