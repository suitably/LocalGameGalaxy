import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Navigate, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { useHeaderLayout } from './context/headerLayoutContextCore';
import { useHomeNavigation } from './components/Layout/useHomeNavigation';
import { useWebBack } from './components/Layout/useWebBack';
import { closeTopModal, findOpenModal, resolveBackAction } from './lib/backNavigation';
import { App as CapacitorApp } from '@capacitor/app';
import { MainLayout } from './components/Layout/MainLayout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { gameRegistry } from './lib/gameRegistry';
import { hashRouteTarget } from './lib/hashRoute';
import { ServerSetupPrompt } from './components/connection/ServerSetupPrompt';
import { openFeedback } from './lib/feedbackDialog';
import { runBackHandlers } from './lib/backButton';
import { TV_START_PATH, useTvStartRedirect } from './features/tv/useTvStartRedirect';
import { NotFound } from './features/hub/NotFound';
import { LoadingState } from './components/common/LoadingState';
import { useAppUpdate } from './features/appUpdate/useAppUpdate';
import { noteAppStart } from './features/party/logic/stammtischStart';
import { useStorageWarning } from './features/storageWarning/useStorageWarning';
import { LocalNetworkPrompt } from './features/localNetwork/LocalNetworkPrompt';

// Route-level code splitting: the hub and settings load on first visit (the party lobby is a
// catalogue entry like the games, see src/lib/catalog/entries.ts).
const Hub = lazy(() => import('./features/hub/Hub').then((m) => ({ default: m.Hub })));
const Settings = lazy(() =>
  import('./features/settings/Settings').then((m) => ({ default: m.Settings })),
);
// "Use as screen" start page of the Android TV app (#917)
const TvStartScreen = lazy(() =>
  import('./features/tv/TvStartScreen').then((m) => ({ default: m.TvStartScreen })),
);

// Loading fallback component
const LoadingFallback = () => <LoadingState sx={{ minHeight: '100dvh' }} />;

function FeedbackRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    navigate('/', { replace: true });
    setTimeout(openFeedback, 50);
  }, [navigate]);
  return null;
}

// Inner component to use navigation hook
function AppRoutes() {
  const location = useLocation();
  useTvStartRedirect();
  useAppUpdate();
  useStorageWarning();

  const { homeAction } = useHeaderLayout();
  const headerArrow = useHomeNavigation(homeAction, location.pathname.startsWith('/settings'));
  const headerArrowRef = useRef(headerArrow);
  const homeActionPresent = homeAction !== null;
  const homeActionPresentRef = useRef(homeActionPresent);
  useEffect(() => {
    headerArrowRef.current = headerArrow;
    homeActionPresentRef.current = homeActionPresent;
  }, [headerArrow, homeActionPresent]);
  useWebBack(homeActionPresent, homeActionPresentRef, headerArrowRef);

  useEffect(() => {
    const handleBackButton = () => {
      // same outcome as the header arrow; a mounted screen (e.g. the Melodiq Notes stage) may take
      // the press via registerBackHandler, and open dialogs/menus/drawers close first
      const action = resolveBackAction({
        modalOpen: findOpenModal() !== null,
        runHandlers: runBackHandlers,
        homeActionPresent: homeActionPresentRef.current,
        pathname: window.location.pathname,
      });
      if (action === 'close-modal') closeTopModal();
      else if (action === 'exit-app') CapacitorApp.exitApp();
      else if (action === 'home-action' || action === 'header-default') headerArrowRef.current();
    };

    const listener = CapacitorApp.addListener('backButton', handleBackButton);
    return () => {
      listener.then((l) => l.remove());
    };
  }, []);

  // An invite link opened or scanned in the app: `/#/party?room=…` (before the hub mounts)
  const linkTarget = hashRouteTarget(location, (path) => !!gameRegistry.findGameByPath(path));
  // Before the hub can mount: its Stammtisch auto-open asks where the session started.
  useState(() => noteAppStart(location.pathname === '/' && !linkTarget));
  if (linkTarget) return <Navigate to={linkTarget} replace />;

  return (
    <Routes>
      <Route path="/" element={<MainLayout />}>
        <Route
          index
          element={
            <Suspense fallback={<LoadingFallback />}>
              <Hub />
            </Suspense>
          }
        />
        <Route
          path="settings/*"
          element={
            <Suspense fallback={<LoadingFallback />}>
              <Settings />
            </Suspense>
          }
        />
        <Route path="feedback" element={<FeedbackRedirect />} />
        {/* Game routes from the catalogue, including those without a hub tile (Gartic Phone) */}
        {gameRegistry.getGames().map((game) => (
          <Route
            key={game.id}
            path={game.route}
            element={
              // keep-alive games render in KeepAliveGames (MainLayout), outside the outlet
              game.keepAlive ? null : (
                <ErrorBoundary componentName={game.id}>
                  <Suspense fallback={<LoadingFallback />}>{game.component}</Suspense>
                </ErrorBoundary>
              )
            }
          />
        ))}

        {/* Dynamic Game Nested Routes (e.g. Melodiq Queue) */}
        {gameRegistry.getGames().flatMap((game) =>
          (game.nestedRoutes || []).map((nr) => (
            <Route
              key={`${game.id}-${nr.path}`}
              path={nr.path}
              element={
                <ErrorBoundary componentName={`${game.id} - ${nr.path}`}>
                  <Suspense fallback={<LoadingFallback />}>{nr.component}</Suspense>
                </ErrorBoundary>
              }
            />
          )),
        )}
        <Route path="*" element={<NotFound />} />
      </Route>

      <Route
        path={TV_START_PATH}
        element={
          <Suspense fallback={<LoadingFallback />}>
            <TvStartScreen />
          </Suspense>
        }
      />

      {/* Dynamic Standalone Routes (e.g. Melodiq TV Mode) */}
      {gameRegistry.getGames().flatMap((game) =>
        (game.standaloneRoutes || []).map((sr) => (
          <Route
            key={`${game.id}-${sr.path}`}
            path={sr.path}
            element={
              <ErrorBoundary componentName={`${game.id} - Standalone`}>
                <Suspense fallback={<LoadingFallback />}>{sr.component}</Suspense>
              </ErrorBoundary>
            }
          />
        )),
      )}
    </Routes>
  );
}

function App() {
  return (
    <ErrorBoundary componentName="App Root">
      <Suspense fallback={<LoadingFallback />}>
        <AppRoutes />
        <ServerSetupPrompt />
        <LocalNetworkPrompt />
      </Suspense>
    </ErrorBoundary>
  );
}

export default App;
