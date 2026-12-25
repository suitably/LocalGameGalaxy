import React from 'react';
import { AppBar, Toolbar, Typography, IconButton, Box, Tooltip } from '@mui/material';
import HomeIcon from '@mui/icons-material/HomeRounded';
import SettingsIcon from '@mui/icons-material/SettingsRounded';
import FeedbackIcon from '@mui/icons-material/FeedbackRounded';
import InstallMobileIcon from '@mui/icons-material/InstallMobileRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import { useTranslation } from 'react-i18next';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { useTitle } from '../../context/titleContextCore';
import { useGameSettings } from '../../context/GameSettingsContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { gameRegistry } from '../../lib/gameRegistry';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { HeaderOverflowMenu } from './HeaderOverflowMenu';
import { BackgroundPlayerButton } from './BackgroundPlayerButton';
import { splitHeaderItems } from './splitHeaderItems';
import { useHomeNavigation } from './useHomeNavigation';
import { useCompactHeaderActions } from './useCompactHeaderActions';
import { PWAInstallDialog } from '../pwa/PWAInstallDialog';
import { openFeedback } from '../../lib/feedbackDialog';
import { returnRoute } from '../../lib/hashRoute';
import { settingsPath } from '../../lib/settingsRoutes';
import { HIDDEN_ON_SCREEN } from '../feedback/hiddenOnScreen';
import { useIsDesktop, useIsPhone, useIsShortLandscape } from '../../hooks/useBreakpoint';

export const GlobalHeader: React.FC = () => {
  const { t } = useTranslation();
  const { customHeaderTitle, menuItems, homeAction, customHeaderActions, hideHome } =
    useHeaderLayout();
  const { title } = useTitle();
  const { openGameSettings } = useGameSettings();
  const navigate = useNavigate();
  const location = useLocation();
  const isLargeScreen = useIsDesktop();
  const isPhone = useIsPhone();
  const dense = useIsShortLandscape();
  // Dense (phone landscape) uses the small icon set like portrait phones.
  const isSmallScreen = isPhone || dense;
  const { maxPhoneItems, titleRef, toolbarRef } = useCompactHeaderActions(isPhone);
  const activeGame = gameRegistry.findGameByPath(location.pathname);
  const isSettingsPage = location.pathname.startsWith('/settings');
  const { isStandalone, isInstallable, installApp, showIOSGuide, setShowIOSGuide } =
    usePWAInstall();

  const handleHomeClick = useHomeNavigation(homeAction, isSettingsPage);

  // Desktop: all items in the toolbar. Otherwise showAlways items (max two on phones); rest in overflow.
  const { toolbar: visibleInToolbar, overflow: overflowItems } = splitHeaderItems(menuItems, {
    isDesktop: isLargeScreen,
    isPhone,
    maxPhoneItems,
  });
  // Phones on a game page: reporting a problem moves into the menu, the row belongs to the game (#1287)
  const feedbackInMenu = isSmallScreen && activeGame !== undefined;
  const feedbackItem = {
    label: t('feedback.title'),
    icon: <FeedbackIcon fontSize="small" />,
    action: openFeedback,
  };
  const toolbarItemSx = { p: dense ? 1 : 1.25, minWidth: 44, minHeight: 44 };

  return (
    <>
      <AppBar
        position="static"
        elevation={0}
        sx={{
          bgcolor: 'background.paper',
          backgroundImage: 'none',
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Toolbar
          ref={toolbarRef}
          sx={{
            alignItems: 'center',
            minHeight: dense ? { xs: 44, sm: 44 } : { xs: 48, sm: 56 },
            px: { xs: 1, sm: 2 },
          }}
        >
          {(!hideHome || homeAction || isSettingsPage) && (
            <Tooltip title={homeAction || isSettingsPage ? t('common.back') : t('common.home')}>
              <IconButton
                size="medium"
                edge="start"
                color="inherit"
                aria-label={homeAction || isSettingsPage ? t('common.back') : t('common.home')}
                sx={{
                  mr: { xs: 0.5, sm: 1.5 },
                  p: { xs: 0.75, sm: 1.25 },
                  minWidth: 44,
                  minHeight: 44,
                }}
                onClick={handleHomeClick}
              >
                {homeAction || isSettingsPage ? (
                  <ArrowBackRoundedIcon fontSize={isSmallScreen ? 'small' : 'medium'} />
                ) : (
                  <HomeIcon fontSize={isSmallScreen ? 'small' : 'medium'} />
                )}
              </IconButton>
            </Tooltip>
          )}

          {customHeaderTitle && !isSettingsPage ? (
            <Box
              ref={titleRef}
              sx={{ flexGrow: 1, minWidth: 0, display: 'flex', alignItems: 'center' }}
            >
              <Typography component="h1" sx={HIDDEN_ON_SCREEN}>
                {title || t('app.title')}
              </Typography>
              {customHeaderTitle}
            </Box>
          ) : (
            <Typography
              variant="h6"
              component="h1"
              ref={titleRef}
              sx={{
                flexGrow: 1,
                minWidth: 0,
                fontSize: { xs: 'clamp(0.9rem, 4.4vw, 1.05rem)', sm: '1.25rem' },
                fontWeight: 600,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                ml: hideHome && !homeAction && !isSettingsPage ? { xs: 1, sm: 1.5 } : 0,
              }}
            >
              {title || t('app.title')}
            </Typography>
          )}

          {/* PWA Install Button when not in standalone mode */}
          {!isStandalone && isInstallable && (
            <Tooltip title={t('app.install_pwa')}>
              <IconButton
                color="primary"
                onClick={installApp}
                sx={{ ml: 0.5, ...toolbarItemSx }}
                aria-label={t('app.install_pwa')}
              >
                <InstallMobileIcon fontSize={isSmallScreen ? 'small' : 'medium'} />
              </IconButton>
            </Tooltip>
          )}

          {/* A kept-alive game that plays behind this page (#890) */}
          <BackgroundPlayerButton iconSize={isSmallScreen ? 'small' : 'medium'} />

          {/* One settings gear: game sheet on games with settings, app settings elsewhere; hidden on /settings */}
          {!isSettingsPage && (
            <Tooltip title={t('settings.title')}>
              <IconButton
                color="inherit"
                aria-label={t('settings.title')}
                onClick={() =>
                  activeGame?.settings
                    ? openGameSettings()
                    : navigate(settingsPath({ kind: 'list' }), {
                        state: { from: returnRoute(location) },
                      })
                }
                sx={{ ml: 0.5, ...toolbarItemSx }}
              >
                <SettingsIcon fontSize={isSmallScreen ? 'small' : 'medium'} />
              </IconButton>
            </Tooltip>
          )}

          {!feedbackInMenu && (
            <Tooltip title={feedbackItem.label}>
              <IconButton
                id="feedback-button"
                color="inherit"
                aria-label={feedbackItem.label}
                onClick={openFeedback}
                sx={{ ml: 0.5, ...toolbarItemSx }}
              >
                <FeedbackIcon fontSize={isSmallScreen ? 'small' : 'medium'} />
              </IconButton>
            </Tooltip>
          )}

          {/* Always Visible Actions (Custom actions like CastButton usually stay visible) */}
          {customHeaderActions}

          {/* Toolbar Items (Desktop) */}
          {visibleInToolbar.map((item, index) => (
            <Tooltip key={index} title={item.label} describeChild>
              <span>
                <IconButton
                  aria-label={item.label}
                  color="inherit"
                  onClick={item.action}
                  disabled={item.disabled}
                  sx={toolbarItemSx}
                >
                  {item.icon}
                </IconButton>
              </span>
            </Tooltip>
          ))}

          <HeaderOverflowMenu
            items={feedbackInMenu ? [...overflowItems, feedbackItem] : overflowItems}
            iconSize={isSmallScreen ? 'small' : 'medium'}
          />
        </Toolbar>
      </AppBar>
      <PWAInstallDialog open={showIOSGuide} onClose={() => setShowIOSGuide(false)} />
    </>
  );
};
