import { forwardRef, type ComponentProps } from 'react';
import { Box } from '@mui/material';
import { PhonePartChoiceProvider } from '../gameplay/components/PhonePartChoiceProvider';
import { MelodiqSession, type MelodiqSessionHandle } from '../gameplay/MelodiqSession';
import { SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_TOP } from '../../../lib/safeArea';

interface PersistentSessionLayerProps extends ComponentProps<typeof MelodiqSession> {
  /** Session is shown full screen; otherwise it stays mounted but hidden. */
  visible: boolean;
}

/** Full-screen container that keeps the MelodiqSession mounted while the user browses. */
export const PersistentSessionLayer = forwardRef<MelodiqSessionHandle, PersistentSessionLayerProps>(
  ({ visible, ...sessionProps }, ref) => (
    <Box
      sx={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        pt: SAFE_TOP,
        pb: SAFE_BOTTOM,
        pl: SAFE_LEFT,
        pr: SAFE_RIGHT,
        zIndex: visible ? 1400 : -1, // Below everything if hidden
        visibility: visible ? 'visible' : 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {sessionProps.isClient ? (
        <PhonePartChoiceProvider
          clientDeviceId={sessionProps.clientDeviceId}
          activeSessionOverride={sessionProps.activeSessionOverride}
        >
          <MelodiqSession ref={ref} {...sessionProps} />
        </PhonePartChoiceProvider>
      ) : (
        <MelodiqSession ref={ref} {...sessionProps} />
      )}
    </Box>
  ),
);

PersistentSessionLayer.displayName = 'PersistentSessionLayer';
