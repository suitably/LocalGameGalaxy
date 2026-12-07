import React from 'react';
import { Box } from '@mui/material';
import { Outlet, useLocation } from 'react-router-dom';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { GlobalHeader } from './GlobalHeader';
import { FeedbackDialog } from '../feedback/FeedbackDialog';
import { KeepAliveGames } from './KeepAliveGames';
import { isKeepAlivePath } from './keepAliveRoutes';
import { BackgroundPlayerProvider } from '../../context/BackgroundPlayerContext';

export const MainLayout: React.FC = () => {
  const location = useLocation();
  const { headerHidden } = useHeaderLayout();
  // Prefix match: `/settings/games/<id>` is a scrolling settings page, not a game route.
  const isGame = location.pathname.startsWith('/games/') || location.pathname.startsWith('/party');
  // A keep-alive game renders in `KeepAliveGames`, which stays mounted when another page shows
  const isKeptGame = isKeepAlivePath(location.pathname);

  return (
    <BackgroundPlayerProvider>
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          height: '100dvh',
          maxHeight: '100dvh',
          width: '100vw',
          overflow: 'hidden',
          pt: 'var(--safe-area-inset-top, env(safe-area-inset-top, 0px))',
          pb: 'var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))',
          pl: 'var(--safe-area-inset-left, env(safe-area-inset-left, 0px))',
          pr: 'var(--safe-area-inset-right, env(safe-area-inset-right, 0px))',
        }}
      >
        {!headerHidden && <GlobalHeader />}

        <KeepAliveGames />
        {isKeptGame ? null : isGame ? (
          <Box sx={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <Outlet />
          </Box>
        ) : (
          <Box
            sx={{
              flex: 1,
              overflowY: 'auto',
              overflowX: 'hidden',
              WebkitOverflowScrolling: 'touch',
              // Hub and settings use the full width (#923): page gutter only (DESIGN.md §4).
              px: { xs: 1.5, sm: 3 },
              py: { xs: 2, sm: 3, md: 4 },
              width: '100%',
            }}
          >
            <Outlet />
          </Box>
        )}
      </Box>
      <FeedbackDialog />
    </BackgroundPlayerProvider>
  );
};
