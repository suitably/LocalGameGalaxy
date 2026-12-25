/**
 * What's New: a bottom sheet on phones, a side panel on larger screens [ID: COMP-WHATS-NEW]
 *
 * Opened by `openWhatsNew()` from the notice after an update and from Settings → About.
 */
import React, { useEffect, useState } from 'react';
import NewReleasesRoundedIcon from '@mui/icons-material/NewReleasesRounded';
import { useTranslation } from 'react-i18next';
import { useIsPhone } from '../../hooks/useBreakpoint';
import { whatsNewSince } from '../../lib/whatsNew/lastVersion';
import { WHATS_NEW_OPEN_EVENT } from '../../lib/whatsNew/openWhatsNew';
import { SheetFrame } from '../common/SheetFrame';
import { WhatsNewList } from './WhatsNewList';

export const WhatsNewSheet: React.FC = () => {
  const { t } = useTranslation();
  const isPhone = useIsPhone();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleOpen = () => setOpen(true);
    window.addEventListener(WHATS_NEW_OPEN_EVENT, handleOpen);
    return () => window.removeEventListener(WHATS_NEW_OPEN_EVENT, handleOpen);
  }, []);

  return (
    <SheetFrame
      anchor={isPhone ? 'bottom' : 'right'}
      open={open}
      onClose={() => setOpen(false)}
      title={t('whats_new.title')}
      icon={<NewReleasesRoundedIcon color="primary" />}
      aboveBars
    >
      <WhatsNewList since={whatsNewSince()} />
    </SheetFrame>
  );
};
