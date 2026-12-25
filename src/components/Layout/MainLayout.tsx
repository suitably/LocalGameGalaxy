import React from 'react';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation } from 'react-router-dom';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { GlobalHeader } from './GlobalHeader';
import { FeedbackDialog } from '../feedback/FeedbackDialog';
import { WhatsNewSheet } from '../whatsNew/WhatsNewSheet';
import { KeepAliveGames } from './KeepAliveGames';
import { isKeepAlivePath } from './keepAliveRoutes';
import { MAIN_CONTENT_ID, usePageFocus } from './usePageFocus';
import { usePageScroll } from './usePageScroll';
import { useRecordPlayed } from './useRecordPlayed';
import { BackgroundPlayerProvider } from '../../context/BackgroundPlayerContext';
import { SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_TOP } from '../../lib/safeArea';

export const MainLayout: React.FC = () => {
  const location = useLocation();
  const { t } = useTranslation();
  const { headerHidden } = useHeaderLayout();
  usePageFocus();
  useRecordPlayed();
  const pageRef = usePageScroll<HTMLDivElement>();
  // Prefix match: `/settings/games/<id>` is a scrolling settings page, not a game route.
  const isGame = location.pathname.startsWith('/games/') || location.pathname.startsWith('/party');
  // A keep-alive game renders in `KeepAliveGames`, which stays mounted when another page shows
  const isKeptGame = isKeepAlivePath(location.pathname);

  return (
    <BackgroundPlayerProvider>
      <Box
        data-print-flow
        sx={{
          display: 'flex',
          flexDirection: 'column',
          height: '100dvh',
          maxHeight: '100dvh',
          width: '100%',
          overflow: 'hidden',
          pt: SAFE_TOP,
          pb: SAFE_BOTTOM,
          pl: SAFE_LEFT,
          pr: SAFE_RIGHT,
        }}
      >
        <Box
          component="a"
          href={`#${MAIN_CONTENT_ID}`}
          onClick={(e: React.MouseEvent) => {
            e.preventDefault();
            document.getElementById(MAIN_CONTENT_ID)?.focus();
          }}
          sx={{
            position: 'absolute',
            left: 8,
            top: 8,
            zIndex: 'tooltip',
            px: 2,
            py: 1,
            borderRadius: 1,
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            fontWeight: 700,
            textDecoration: 'none',
            transform: 'translateY(-200%)',
            '&:focus': { transform: 'none' },
          }}
        >
          {t('common.a11y.skipToContent')}
        </Box>
        {!headerHidden && <GlobalHeader />}

        <Box
          component="main"
          id={MAIN_CONTENT_ID}
          tabIndex={-1}
          data-print-flow
          sx={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            outline: 'none',
          }}
        >
          <KeepAliveGames />
          {isKeptGame ? null : isGame ? (
            <Box
              data-print-flow
              sx={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
            >
              <Outlet />
            </Box>
          ) : (
            <Box
              data-print-flow
              ref={pageRef}
              sx={{
                flex: 1,
                overflowY: 'auto',
                overflowX: 'hidden',
                WebkitOverflowScrolling: 'touch',
                // Hub and settings use the full width (#923): page gutter only (DESIGN.md §4).
                px: { xs: 2, sm: 3 },
                py: { xs: 2, sm: 3, md: 4 },
                width: '100%',
              }}
            >
              <Outlet />
            </Box>
          )}
        </Box>
      </Box>
      <FeedbackDialog />
      <WhatsNewSheet />
    </BackgroundPlayerProvider>
  );
};
