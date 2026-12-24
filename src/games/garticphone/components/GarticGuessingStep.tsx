import React, { useId, useState } from 'react';
import { Box, Button, Paper, TextField, Typography } from '@mui/material';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import { useTranslation } from 'react-i18next';
import { ExcalidrawViewer } from '../../../modules/drawing';
import { GarticDrawingPending } from './GarticDrawingPending';
import { DRAWING_UNAVAILABLE } from '../logic/garticDrawings';

interface GarticGuessingStepProps {
  canvasData: string;
  onSubmitGuess: (guessText: string) => void;
}

const MAX_GUESS_LENGTH = 70;

export const GarticGuessingStep: React.FC<GarticGuessingStepProps> = ({
  canvasData,
  onSubmitGuess,
}) => {
  const { t } = useTranslation();
  const [guess, setGuess] = useState('');
  const headingId = useId();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guess.trim()) return;
    onSubmitGuess(guess.trim().slice(0, MAX_GUESS_LENGTH));
  };

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        flexGrow: 1,
        minHeight: 0,
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <Typography
        id={headingId}
        component="h2"
        variant="subtitle1"
        textAlign="center"
        sx={{ fontWeight: 800, lineHeight: 1.25, px: 1, pb: 0.75, flexShrink: 0 }}
      >
        {t('gartic.describeHeading')}
      </Typography>

      {/* Viewer Box: Takes the remaining space */}
      <Box
        sx={{
          flexGrow: 1,
          minHeight: 0,
          bgcolor: 'background.paper',
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: 3,
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <Box sx={{ position: 'absolute', inset: 0 }}>
          {canvasData && canvasData !== DRAWING_UNAVAILABLE ? (
            <ExcalidrawViewer data={canvasData} animate={false} />
          ) : (
            <GarticDrawingPending content={canvasData} />
          )}
        </Box>
      </Box>

      {/* Input Form */}
      <Paper
        elevation={0}
        component="form"
        onSubmit={handleSubmit}
        sx={{
          mt: 0.8,
          p: 1.2,
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: 3,
          display: 'flex',
          gap: 1,
          alignItems: 'flex-start',
          bgcolor: 'background.paper',
          flexShrink: 0,
        }}
      >
        <TextField
          size="small"
          fullWidth
          placeholder={t('gartic.describePlaceholder')}
          value={guess}
          onChange={(e) => setGuess(e.target.value.slice(0, MAX_GUESS_LENGTH))}
          variant="outlined"
          inputProps={{ maxLength: MAX_GUESS_LENGTH, 'aria-labelledby': headingId }}
          helperText={`${guess.length}/${MAX_GUESS_LENGTH}`}
          FormHelperTextProps={{ sx: { textAlign: 'right', fontWeight: 600, m: 0 } }}
          sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
        />
        <Button
          type="submit"
          variant="contained"
          color="primary"
          disabled={!guess.trim()}
          aria-label={t('common.send')}
          sx={{
            gap: 1,
            minWidth: 48,
            minHeight: 44,
            px: { xs: 1, sm: 2.5 },
            fontWeight: 700,
            borderRadius: 2,
            whiteSpace: 'nowrap',
          }}
        >
          <SendRoundedIcon fontSize="small" />
          {/* On a phone the field needs the width: its hint and text would be cut off (#1377). */}
          <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
            {t('common.send')}
          </Box>
        </Button>
      </Paper>
    </Box>
  );
};
