import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { CssBaseline } from '@mui/material';
import App from './App';
import { ColorModeProvider } from './context/ColorModeProvider';
import { TitleProvider } from './context/TitleContext';
import { LayoutProvider } from './context/LayoutContext';
import { GameSettingsProvider } from './context/GameSettingsContext';
import { gameRegistry } from './lib/gameRegistry';
import { GameAppProviders } from './components/Layout/GameAppProviders';
import { NotificationProvider } from './components/feedback/NotificationProvider';
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import '@fontsource-variable/figtree';
import './lib/i18n';
import './index.css';
import { registerSW } from 'virtual:pwa-register';
import { createLogger } from './lib/logger';
import { installChunkErrorRecovery } from './lib/chunkReload';
import { applyTextSize, loadTextSize } from './lib/textSize';
import { rememberFirstVersion } from './lib/whatsNew/lastVersion';

installChunkErrorRecovery();
// Before the first render, so nothing jumps.
applyTextSize(loadTextSize());
// Before i18n stores the language, which tells a first install from an update.
rememberFirstVersion();

const log = createLogger('PWA');

// Auto-register service worker for PWA offline capabilities and update management
registerSW({
  immediate: true,
  onNeedRefresh() {
    log.debug('PWA update available, will refresh automatically.');
  },
  onOfflineReady() {
    log.debug('PWA is ready to work offline.');
  },
});

import { SafeArea } from 'capacitor-plugin-safe-area';

const initSafeArea = async () => {
  try {
    const { insets } = await SafeArea.getSafeAreaInsets();
    for (const [key, value] of Object.entries(insets)) {
      document.documentElement.style.setProperty(`--safe-area-inset-${key}`, `${value}px`);
    }
    SafeArea.addListener('safeAreaChanged', (data) => {
      for (const [key, value] of Object.entries(data.insets)) {
        document.documentElement.style.setProperty(`--safe-area-inset-${key}`, `${value}px`);
      }
    });
  } catch (e) {
    console.warn('SafeArea plugin not available (probably running in browser)', e);
  }
};
initSafeArea();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <BrowserRouter>
      <ColorModeProvider>
        <CssBaseline />
        <NotificationProvider>
          <GameAppProviders>
            <TitleProvider>
              <LayoutProvider>
                <GameSettingsProvider resolveGame={(path) => gameRegistry.findGameByPath(path)}>
                  <React.Suspense fallback={null}>
                    <App />
                  </React.Suspense>
                </GameSettingsProvider>
              </LayoutProvider>
            </TitleProvider>
          </GameAppProviders>
        </NotificationProvider>
      </ColorModeProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
