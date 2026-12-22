/**
 * Shows the toasts of `useNotify()`, one at a time [ID: COMP-NOTIFICATION-PROVIDER]
 *
 * Top centre, offset by the system bars (`snackbarSafeAreaOverrides` in the theme). Screen readers
 * get the text from two live regions that stay mounted: polite for info and success, assertive
 * for warnings and errors.
 */
import React, { useCallback, useRef, useState } from 'react';
import { Alert, Box, Snackbar } from '@mui/material';
import { NotifyContext, type Notify } from '../../hooks/notifyContextCore';
import { enqueueNotice, noticeDuration, type Notice } from '../../lib/notifyQueue';

/** In the accessibility tree, not on screen. */
const HIDDEN = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
} as const;

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [queue, setQueue] = useState<readonly Notice[]>([]);
  const [closingId, setClosingId] = useState<number | null>(null);
  const lastId = useRef(0);

  const notify = useCallback<Notify>((message, severity = 'info') => {
    if (!message) return;
    const notice = { id: ++lastId.current, message, severity };
    setQueue((prev) => enqueueNotice(prev, notice));
  }, []);

  const current = queue[0];
  const urgent = current?.severity === 'warning' || current?.severity === 'error';
  const close = () => setClosingId(current.id);
  const announce = (show: boolean) => show && <span key={current.id}>{current.message}</span>;

  return (
    <NotifyContext.Provider value={notify}>
      {children}
      <Box role="status" sx={HIDDEN}>
        {announce(!!current && !urgent)}
      </Box>
      <Box role="alert" sx={HIDDEN}>
        {announce(!!current && urgent)}
      </Box>
      {current && (
        <Snackbar
          key={current.id}
          open={closingId !== current.id}
          autoHideDuration={noticeDuration(queue)}
          // A tap elsewhere is part of playing, it does not dismiss the notice.
          onClose={(_event, reason) => reason !== 'clickaway' && close()}
          anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
          slotProps={{ transition: { onExited: () => setQueue((prev) => prev.slice(1)) } }}
        >
          <Alert
            role="presentation"
            severity={current.severity}
            variant="filled"
            onClose={close}
            sx={{ width: '100%' }}
          >
            {current.message}
          </Alert>
        </Snackbar>
      )}
    </NotifyContext.Provider>
  );
};
