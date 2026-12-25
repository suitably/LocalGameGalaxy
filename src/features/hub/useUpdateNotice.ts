/**
 * "Updated to 1.6" with the action What's New, once after an update [ID: HOOK-UPDATE-NOTICE]
 *
 * Only on the hub: a guest who opens an invite link is not interrupted and gets it on the next visit
 * to the start page.
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../hooks/notifyContextCore';
import { createLogger } from '../../lib/logger';
import { takeUpdate } from '../../lib/whatsNew/lastVersion';
import { openWhatsNew } from '../../lib/whatsNew/openWhatsNew';
import { shortVersion } from '../../lib/whatsNew/releases';

const log = createLogger('WhatsNew');

export function useUpdateNotice(): void {
  const notify = useNotify();
  // the texts load after the first render; without them the notice would show its key
  const { t, ready } = useTranslation();

  useEffect(() => {
    if (!ready) return;
    let mounted = true;
    takeUpdate(() => mounted)
      .then((version) => {
        if (!version) return;
        notify(t('whats_new.updated', { version: shortVersion(version) }), 'info', {
          label: t('whats_new.title'),
          onClick: openWhatsNew,
        });
      })
      .catch((e: unknown) => log.debug('release list not loaded, trying again next time', e));
    return () => {
      mounted = false;
    };
  }, [notify, ready, t]);
}
