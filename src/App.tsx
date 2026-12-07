import { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, useNavigate } from 'react-router-dom';
import { CircularProgress, Box } from '@mui/material';
import { App as CapacitorApp } from '@capacitor/app';
import { MainLayout } from './components/Layout/MainLayout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { gameRegistry } from './lib/gameRegistry';
import { useServerUrlAutoConnect } from './hooks/useServerUrlAutoConnect';
import { hasGitHubPAT } from './lib/github';
import { runBackHandlers } from './lib/backButton';
import { settingsPath } from './features/settings/settingsRoutes';
import { TV_START_PATH, useTvStartRedirect } from './features/tv/useTvStartRedirect';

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
const LoadingFallback = () => (
  <Box display="flex" justifyContent="center" alignItems="center" minHeight="100dvh">
    <CircularProgress />
  </Box>
);

function FeedbackRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!hasGitHubPAT()) {
      navigate(settingsPath({ kind: 'app', section: 'integrations', highlight: 'pat' }), {
        replace: true,
      });
    } else {
      navigate('/', { replace: true });
      setTimeout(() => {
        window.dispatchEvent(new Event('feedback:open'));
      }, 50);
    }
  }, [navigate]);
  return null;
}

// Inner component to use navigation hook
function AppRoutes() {
  const navigate = useNavigate();
  useServerUrlAutoConnect();
  useTvStartRedirect();

  useEffect(() => {
    const handleBackButton = () => {
      // If a modal, dialog or drawer is currently open, close it first via Escape
      const openModal = document.querySelector(
        'dialog[open], .MuiDialog-root, .MuiModal-root:not([aria-hidden="true"])',
      );
      if (openModal) {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }),
        );
        return;
      }

      // a mounted screen (e.g. the Melodiq Notes stage) may take the press before the default
      if (runBackHandlers()) return;

      if (window.location.pathname === '/') {
        CapacitorApp.exitApp();
      } else {
        navigate(-1);
      }
    };

    const listener = CapacitorApp.addListener('backButton', handleBackButton);
    return () => {
      listener.then((l) => l.remove());
    };
  }, [navigate]);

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
      </Suspense>
    </ErrorBoundary>
  );
}

export default App;
