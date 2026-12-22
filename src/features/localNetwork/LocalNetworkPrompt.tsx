import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { answerLocalNetworkPrompt, needsLocalNetworkPrompt } from '../../lib/localNetwork';

/** Explains the Android local network permission once, before the system asks for it (#965). */
export function LocalNetworkPrompt() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    void needsLocalNetworkPrompt().then(setOpen);
  }, []);

  const answer = (allow: boolean) => {
    setOpen(false);
    void answerLocalNetworkPrompt(allow);
  };

  return (
    <ConfirmDialog
      open={open}
      title={t('localNetwork.title')}
      message={t('localNetwork.message')}
      confirmText={t('localNetwork.allow')}
      cancelText={t('localNetwork.later')}
      onConfirm={() => answer(true)}
      onCancel={() => answer(false)}
      // An accidental back press or backdrop tap is no answer: ask again on the next start.
      onDismiss={() => setOpen(false)}
    />
  );
}
