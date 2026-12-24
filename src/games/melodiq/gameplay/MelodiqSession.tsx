import React, { forwardRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, Typography } from '@mui/material';
import { ScoreBoard } from './ScoreBoard';
import { ErrorBoundary } from '../../../components/ErrorBoundary';
import { useMelodiqSessionCore } from './hooks/useMelodiqSessionCore';
import { SessionStage } from './components/SessionStage';
import { SingerQuestionDialog } from './components/SingerQuestionDialog';
import { SessionFolderPrompt } from './components/SessionFolderPrompt';
import { isOnScoreBoard, pickResults, toScoreBoardRow } from './logic/scoreBoardRanking';
import type { MelodiqSessionHandle, MelodiqSessionProps } from './types';

export type { MelodiqSessionHandle, MelodiqSessionProps } from './types';

const MelodiqSessionContent = forwardRef(
  (props: MelodiqSessionProps, ref: React.ForwardedRef<MelodiqSessionHandle>): React.ReactNode => {
    const { song, onExit, onMinimize, suppressResults = false, passiveResults } = props;
    const { t } = useTranslation();
    const core = useMelodiqSessionCore(props, ref);
    const { isPassive } = core.flags;
    const { parsedSong, contentLoading, loadError, needsFolderAccess, folderInputRef } = core;
    const { handleFolderInputChange, audioCtrl, players, results, singerQuestion } = core;

    if (loadError) {
      return (
        <Box
          sx={{
            bgcolor: 'black',
            height: '100%',
            color: 'white',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2,
            p: 3,
          }}
        >
          <Typography variant="h6" color="error" align="center">
            {t(loadError)}
          </Typography>
          <Button variant="contained" onClick={() => onExit(true)}>
            {t('melodiq.session.exit')}
          </Button>
        </Box>
      );
    }

    if (!audioCtrl.isPausedForScore && (contentLoading || !parsedSong)) {
      return (
        <Box
          sx={{
            bgcolor: 'black',
            height: '100%',
            color: 'white',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Typography>{t('melodiq.session.loading')}</Typography>
        </Box>
      );
    }

    if (needsFolderAccess) {
      return (
        <SessionFolderPrompt
          artist={song.artist}
          title={song.title}
          folderInputRef={folderInputRef}
          onFolderInputChange={handleFolderInputChange}
          onExit={onExit}
        />
      );
    }

    const showsResults = audioCtrl.isFinished && !suppressResults;
    return (
      <>
        {showsResults ? (
          <ScoreBoard
            players={pickResults(
              { isPassive, results, passiveResults },
              players
                .filter((p) => isOnScoreBoard(p.config, p.score))
                .map((p) => toScoreBoardRow(p)),
            )}
            onExit={onExit}
            isPassive={isPassive}
            onMinimize={onMinimize}
            onChooseSinger={singerQuestion.canAsk ? singerQuestion.ask : undefined}
          />
        ) : (
          <SessionStage session={props} core={core} />
        )}
        <SingerQuestionDialog question={singerQuestion} />
      </>
    );
  },
);
MelodiqSessionContent.displayName = 'MelodiqSessionContent';

const SessionCrashed: React.FC<{ onExit: () => void }> = ({ onExit }) => {
  const { t } = useTranslation();
  return (
    <Box
      sx={{
        bgcolor: 'black',
        height: '100%',
        color: 'white',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Typography variant="h5" color="error">
        {t('melodiq.session.crashed')}
      </Typography>
      <Button onClick={onExit} sx={{ mt: 2 }} variant="contained">
        {t('melodiq.session.exit')}
      </Button>
    </Box>
  );
};

export const MelodiqSession = forwardRef<MelodiqSessionHandle, MelodiqSessionProps>(
  (props, ref) => (
    <ErrorBoundary fallback={<SessionCrashed onExit={() => props.onExit(true)} />}>
      <MelodiqSessionContent {...props} ref={ref} />
    </ErrorBoundary>
  ),
);
MelodiqSession.displayName = 'MelodiqSession';
