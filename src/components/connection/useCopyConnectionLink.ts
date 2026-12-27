/** Copies a connection link (it carries a token) and says whether that worked. */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { copyText } from '../../hooks/useCopyToClipboard';
import { useNotify } from '../../hooks/notifyContextCore';

export function useCopyConnectionLink(): (link: string) => Promise<void> {
  const { t } = useTranslation();
  const notify = useNotify();
  return useCallback(
    async (link: string) => {
      if (await copyText(link)) notify(t('common.copied_to_clipboard'), 'success');
      else notify(t('server.copy_failed'), 'error');
    },
    [notify, t],
  );
}
