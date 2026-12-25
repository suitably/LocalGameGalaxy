/**
 * Shows the toasts of `useNotify()`, one at a time [ID: COMP-NOTIFICATION-PROVIDER]
 *
 * Top centre, offset by the system bars (`snackbarSafeAreaOverrides` in the theme). Screen readers
 * get the text from two live regions that stay mounted: polite for info and success, assertive
 * for warnings and errors.
 */
import React, { useCallback, useRef, useState } from 'react';
import { Alert, Button, Snackbar } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { NotifyContext, type Notify } from '../../hooks/notifyContextCore';
import { enqueueNotice, noticeDuration, type Notice } from '../../lib/notifyQueue';
import { LiveRegions } from './LiveRegions';
import { toastSx } from './toastStyle';

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [queue, setQueue] = useState<readonly Notice[]>([]);
  const [closingId, setClosingId] = useState<number | null>(null);
  const lastId = useRef(0);
  const { t } = useTranslation();

  const notify = useCallback<Notify>((message, severity = 'info', action) => {
    if (!message) return;
    const notice = { id: ++lastId.current, message, severity, action };
    setQueue((prev) => enqueueNotice(prev, notice));
  }, []);

  const current = queue[0];
  const urgent = current?.severity === 'warning' || current?.severity === 'error';
  const close = () => setClosingId(current.id);
  const text = current?.folded
    ? t('notify.more', { count: current.folded.length })
    : current?.message;
  const announce = (show: boolean) => show && <span key={current.id}>{text}</span>;

  return (
    <NotifyContext.Provider value={notify}>
      {children}
      <LiveRegions
        polite={announce(!!current && !urgent)}
        assertive={announce(!!current && urgent)}
      />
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
            onClose={close}
            sx={toastSx(current.severity)}
          >
            {text}
            {current.action && (
              <Button
                color="inherit"
                variant="outlined"
                size="small"
                onClick={() => {
                  current.action?.onClick();
                  close();
                }}
                sx={{ display: 'block', mt: 1 }}
              >
                {current.action.label}
              </Button>
            )}
          </Alert>
        </Snackbar>
      )}
    </NotifyContext.Provider>
  );
};
