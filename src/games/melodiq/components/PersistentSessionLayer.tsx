import { forwardRef, type ComponentProps } from 'react';
import { Box } from '@mui/material';
import { PhonePartChoiceProvider } from '../gameplay/components/PhonePartChoiceProvider';
import { MelodiqSession, type MelodiqSessionHandle } from '../gameplay/MelodiqSession';
import { useEndWhenDeviceAway } from '../hooks/useEndWhenDeviceAway';

interface PersistentSessionLayerProps extends Omit<
  ComponentProps<typeof MelodiqSession>,
  'isMinimised'
> {
  /** Session is shown; otherwise it stays mounted but hidden. */
  visible: boolean;
}

/** Container below the header that keeps the MelodiqSession mounted while the user browses. */
export const PersistentSessionLayer = forwardRef<MelodiqSessionHandle, PersistentSessionLayerProps>(
  ({ visible, ...sessionProps }, ref) => {
    useEndWhenDeviceAway(sessionProps.song.origin, () => sessionProps.onExit?.());
    return (
      <Box
        sx={{
          // Fills the game's area below the GlobalHeader; MainLayout handles the safe areas
          position: 'absolute',
          inset: 0,
          zIndex: visible ? 'drawer' : -1, // Below everything if hidden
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
            <MelodiqSession ref={ref} {...sessionProps} isMinimised={!visible} hasHeader />
          </PhonePartChoiceProvider>
        ) : (
          <MelodiqSession ref={ref} {...sessionProps} isMinimised={!visible} hasHeader />
        )}
      </Box>
    );
  },
);

PersistentSessionLayer.displayName = 'PersistentSessionLayer';
