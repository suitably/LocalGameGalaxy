import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent } from '@mui/material';
import FeedbackIcon from '@mui/icons-material/FeedbackRounded';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FEEDBACK_OPEN_EVENT } from '../../lib/feedbackDialog';
import { canSendFeedback } from '../../lib/feedbackSubmit';
import { DialogTitleBar } from '../common/DialogTitleBar';
import { FeedbackForm } from './FeedbackForm';
import { useFeedbackReport } from './useFeedbackReport';

/** Games listen for typing on `window`; Enter on a button here must not play a move there. */
const keepKeys = (e: React.KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === 'Backspace' || e.key.length === 1) e.stopPropagation();
};

/**
 * "Report a problem", opened by `openFeedback()` over whatever is on screen: the page below stays
 * mounted, so a running game goes on where it was (#1287).
 */
export const FeedbackDialog: React.FC = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const report = useFeedbackReport(pathname);

  useEffect(() => {
    const handleOpen = () => setOpen(true);
    window.addEventListener(FEEDBACK_OPEN_EVENT, handleOpen);
    return () => window.removeEventListener(FEEDBACK_OPEN_EVENT, handleOpen);
  }, []);

  const handleClose = () => setOpen(false);

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      maxWidth="xs"
      fullWidth
      onKeyDown={keepKeys}
      slotProps={{ transition: { onExited: report.closed } }}
    >
      <DialogTitleBar
        icon={<FeedbackIcon color="primary" />}
        title={t('feedback.title')}
        onClose={handleClose}
      />
      <DialogContent>
        <FeedbackForm report={report} canSend={canSendFeedback()} />
      </DialogContent>
    </Dialog>
  );
};
