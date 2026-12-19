import React from 'react';
import { Box } from '@mui/material';
import { Outlet, useLocation } from 'react-router-dom';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { GlobalHeader } from './GlobalHeader';
import { FeedbackDialog } from '../feedback/FeedbackDialog';
import { KeepAliveGames } from './KeepAliveGames';
import { isKeepAlivePath } from './keepAliveRoutes';
import { BackgroundPlayerProvider } from '../../context/BackgroundPlayerContext';
import { SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_TOP } from '../../lib/safeArea';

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
          width: '100%',
          overflow: 'hidden',
          pt: SAFE_TOP,
          pb: SAFE_BOTTOM,
          pl: SAFE_LEFT,
          pr: SAFE_RIGHT,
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
