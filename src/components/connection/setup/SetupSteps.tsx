import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';

export interface SetupStep {
  text: string;
  /** Downloads, a command or a form below the text. */
  content?: React.ReactNode;
}

/** Steps of a tool whose file or command carries the wizard's token. */
export interface ToolStepsProps {
  token: string;
  /**
   * Set on a device that cannot run the server: remembers the saved or copied token for the
   * connect form, and the last step says how to connect instead of offering `localhost` (#2582).
   */
  keepToken?: () => void;
}

const STEPS = ['get', 'start', 'pair'] as const;

/** Every way to host has the same three steps: get it, start it, pair it. */
export const SetupSteps: React.FC<Record<(typeof STEPS)[number], SetupStep>> = (steps) => {
  const { t } = useTranslation();
  return (
    <Box
      component="ol"
      sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexDirection: 'column', gap: 2.5 }}
    >
      {STEPS.map((step, index) => (
        <Box component="li" key={step} sx={{ display: 'flex', gap: 1.5 }}>
          <Box
            aria-hidden
            sx={{
              flexShrink: 0,
              width: 32,
              height: 32,
              display: 'grid',
              placeItems: 'center',
              borderRadius: 999,
              bgcolor: 'action.selected',
              fontWeight: 700,
            }}
          >
            {index + 1}
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography component="h3" variant="subtitle1" sx={{ lineHeight: '32px' }}>
              {t(`server.setup.steps.${step}`)}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {steps[step].text}
            </Typography>
            {steps[step].content && (
              <Box sx={{ mt: 1.5, display: 'flow-root' }}>{steps[step].content}</Box>
            )}
          </Box>
        </Box>
      ))}
    </Box>
  );
};
