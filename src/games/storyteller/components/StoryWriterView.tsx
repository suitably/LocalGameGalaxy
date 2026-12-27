import React, { useEffect, useState, useMemo } from 'react';
import { alpha, Box, Button, Card, CardContent, Stack, TextField, Typography } from '@mui/material';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import { useTranslation } from 'react-i18next';
import { GameLayout } from '../../../components/Layout/GameLayout';
import { StoryContextCard } from './StoryContextCard';
import { ModifierRouletteBar } from './ModifierRouletteBar';
import { ModifierTimerBar } from './ModifierTimerBar';
import { extractPrecedingContext, evaluateRouletteWords } from '../logic/modifiers';
import {
  loadStoryDraft,
  removeStoryDraft,
  saveStoryDraft,
  storyDraftSlot,
} from '../logic/storyDraft';
import { useTurnTimer } from '../hooks/useTurnTimer';
import type { StoryEntry, StoryGameRecord, StoryTurnOptions } from '../types';
import { onHover } from '../../../lib/hover';

interface StoryWriterViewProps {
  game: StoryGameRecord;
  entries: StoryEntry[];
  onSubmitTurn: (text: string, options?: StoryTurnOptions) => Promise<unknown>;
  onFinishStory: () => Promise<unknown>;
  loading?: boolean;
  /** Live in a party room. */
  roomId?: string;
}

/** One turn: mount it anew for the next one (`key`), with its own draft and countdown. */
export const StoryWriterView: React.FC<StoryWriterViewProps> = ({
  game,
  entries,
  onSubmitTurn,
  onFinishStory,
  loading = false,
  roomId,
}) => {
  const { t } = useTranslation();
  const [slot] = useState(() => storyDraftSlot(game, roomId));
  const [draft] = useState(() => loadStoryDraft(slot));
  const [text, setText] = useState(draft?.text ?? '');
  const [submitting, setSubmitting] = useState(false);

  const modifiers = game.options.modifiers;
  const timeAttack = modifiers.timeAttack;
  const wordRoulette = modifiers.wordRoulette;

  const contextView = useMemo(
    () => extractPrecedingContext(entries, modifiers.blindMode),
    [entries, modifiers.blindMode],
  );

  const rouletteEvaluation = useMemo(() => {
    if (!wordRoulette.enabled || !game.currentRequiredWords) return [];
    return evaluateRouletteWords(text, game.currentRequiredWords);
  }, [wordRoulette.enabled, game.currentRequiredWords, text]);

  const allRouletteWordsMet = useMemo(() => {
    if (!wordRoulette.enabled || rouletteEvaluation.length === 0) return true;
    return rouletteEvaluation.every((e) => e.matched);
  }, [wordRoulette.enabled, rouletteEvaluation]);

  const wordsCount = useMemo(() => {
    const trimmed = text.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [text]);

  const submit = async (turnText: string, options?: StoryTurnOptions) => {
    setSubmitting(true);
    try {
      await onSubmitTurn(turnText, options);
      if (roomId) return; // the text stays until the host takes the turn: they may be away
      removeStoryDraft(slot); // the next turn may have replaced this view already
      setText('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSend = async () => {
    const trimmed = text.trim();
    if (!trimmed || !allRouletteWordsMet || submitting || loading) return;
    await submit(trimmed);
  };

  // Time is up: the turn passes on with what was written, or with a fallback sentence.
  const handleTimerExpire = () =>
    void submit(text.trim() || t('storyteller.timeoutFallback'), { timedOut: true });

  const { timeLeft, percentRemaining, isExpiringSoon, isCritical } = useTurnTimer({
    durationSeconds: timeAttack.timeLimitSeconds || 45,
    startSeconds: draft?.secondsLeft,
    isActive: timeAttack.enabled && game.status === 'writing' && !loading && !submitting,
    onExpire: handleTimerExpire,
  });

  const secondsLeft = timeAttack.enabled ? timeLeft : undefined;
  useEffect(() => saveStoryDraft(slot, { text, secondsLeft }), [slot, text, secondsLeft]);

  const finish = async () => {
    await onFinishStory();
    if (!roomId) removeStoryDraft(slot);
  };

  const activePlayer = game.players[game.currentPlayerIndex] || {
    name: t('storyteller.defaultPlayer'),
  };

  return (
    <GameLayout maxWidth="md" disablePadding>
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
          flexGrow: 1,
          py: { xs: 1, sm: 2 },
        }}
      >
        {/* Context from previous turns */}
        <StoryContextCard contextView={contextView} totalEntriesCount={entries.length} />

        {/* Time Attack widget if enabled */}
        {timeAttack.enabled && (
          <ModifierTimerBar
            timeLeft={timeLeft}
            percentRemaining={percentRemaining}
            isExpiringSoon={isExpiringSoon}
            isCritical={isCritical}
          />
        )}

        {/* Word Roulette widget if enabled */}
        {wordRoulette.enabled && <ModifierRouletteBar evaluation={rouletteEvaluation} />}

        {/* Main Text Writing Area */}
        <Card
          variant="outlined"
          sx={{
            bgcolor: (theme) => alpha(theme.palette.text.primary, 0.02),
            borderColor: (theme) => alpha(theme.palette.text.primary, 0.12),
            borderRadius: 2,
            flexGrow: 1,
            display: 'flex',
            flexDirection: 'column',
            minHeight: 180,
          }}
        >
          <CardContent
            sx={{
              p: 2,
              '&:last-child': { pb: 2 },
              display: 'flex',
              flexDirection: 'column',
              flexGrow: 1,
            }}
          >
            <Typography variant="caption" fontWeight={600} sx={{ color: 'text.secondary', mb: 1 }}>
              {t('storyteller.authorInputTitle')}: {activePlayer.name}
            </Typography>

            <TextField
              multiline
              minRows={4}
              maxRows={8}
              fullWidth
              variant="outlined"
              placeholder={t('storyteller.inputPlaceholder')}
              slotProps={{ htmlInput: { 'aria-label': t('storyteller.inputPlaceholder') } }}
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={submitting || loading}
              sx={{
                flexGrow: 1,
                '& .MuiOutlinedInput-root': {
                  bgcolor: (theme) => alpha(theme.palette.background.default, 0.4),
                  color: 'text.primary',
                  fontSize: { xs: '0.95rem', sm: '1rem' },
                  lineHeight: 1.6,
                  fontFamily: 'Georgia, serif',
                  '& fieldset': { borderColor: (theme) => alpha(theme.palette.text.primary, 0.15) },
                  ...onHover(
                    { borderColor: 'secondary.main' },
                    { borderColor: (theme) => alpha(theme.palette.text.primary, 0.15) },
                    ' fieldset',
                  ),
                  '&.Mui-focused fieldset': { borderColor: 'secondary.main' },
                },
              }}
            />

            <Box
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                mt: 1.5,
                flexWrap: 'wrap',
                gap: 1,
              }}
            >
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {wordsCount} {t('storyteller.words')} | {text.length} {t('storyteller.characters')}
              </Typography>

              <Stack direction="row" spacing={1}>
                {entries.length >= 2 && (
                  <Button
                    variant="outlined"
                    color="inherit"
                    size="small"
                    onClick={finish}
                    disabled={submitting || loading}
                    startIcon={<CheckCircleOutlineRoundedIcon />}
                    sx={{ borderColor: (theme) => alpha(theme.palette.text.primary, 0.2) }}
                  >
                    {t('storyteller.finishStory')}
                  </Button>
                )}

                <Button
                  variant="contained"
                  size="small"
                  onClick={handleSend}
                  disabled={!text.trim() || !allRouletteWordsMet || submitting || loading}
                  startIcon={<SendRoundedIcon />}
                  sx={{
                    fontWeight: 600,
                    px: 2,
                  }}
                >
                  {t('storyteller.submitTurn')}
                </Button>
              </Stack>
            </Box>
          </CardContent>
        </Card>
      </Box>
    </GameLayout>
  );
};
