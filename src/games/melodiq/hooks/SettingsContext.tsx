import React, { useState, useCallback, useEffect } from 'react';
import { useMultiChannelSync } from '../../../modules/sync';
import { TV_CONTROL_SYNC, type TvControlMessage } from '../logic/syncChannels';
import {
  loadSettings,
  persistSettings,
  persistSingleSetting,
  type SettingsState,
} from './settingsStorage';
import { mergeHostSettings } from '../logic/tvSettings';
import { SettingsContext } from './settingsContextCore';
import {
  consumeHelperSetupFromUrl,
  readHelperSetupParams,
  withHelperSetup,
} from './helperSetupUrl';

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // A setup link (`?helperUrl=…`) applies on the first render; the effect below stores it
  const [settings, setSettings] = useState<SettingsState>(() =>
    withHelperSetup(loadSettings(), readHelperSetupParams(window.location.search)),
  );
  // Settings changes made in another window of this device (e.g. the TV window) reload from storage
  const { publish: publishLocal } = useMultiChannelSync<TvControlMessage>({
    ...TV_CONTROL_SYNC,
    selfEcho: false,
    onMessage: (message) => {
      if (message?.type === 'SETTINGS_UPDATE') {
        setSettings(loadSettings());
      }
    },
  });

  const updateSetting = useCallback(
    <K extends keyof SettingsState>(key: K, value: SettingsState[K]) => {
      // Persist before telling other windows: they reload from storage on SETTINGS_UPDATE, and a
      // write inside the state updater may run after that, so they would load the old value.
      persistSingleSetting(key, value);
      setSettings((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));

      publishLocal({ type: 'SETTINGS_UPDATE', payload: { [key]: value } });
      window.dispatchEvent(
        new CustomEvent('melodiq_settings_updated', { detail: { [key]: value } }),
      );
    },
    [publishLocal],
  );

  const resetSettings = useCallback(
    (newState: SettingsState) => {
      setSettings((prev) => {
        if (JSON.stringify(prev) === JSON.stringify(newState)) return prev;
        persistSettings(newState);
        return newState;
      });

      publishLocal({ type: 'SETTINGS_UPDATE', payload: newState });
      window.dispatchEvent(new CustomEvent('melodiq_settings_updated', { detail: newState }));
    },
    [publishLocal],
  );

  const applyRemoteSettings = useCallback((payload: unknown) => {
    setSettings((prev) => mergeHostSettings(prev, payload));
  }, []);

  const saveSettings = useCallback(() => {
    persistSettings(settings);
  }, [settings]);

  // Listen for cross-tab storage changes (broadcast updates: see useMultiChannelSync above)
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key && e.key.startsWith('melodiq_')) {
        setSettings(loadSettings());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Helper setup from the URL: the state above already has it, here it is stored and announced
  useEffect(() => {
    if (consumeHelperSetupFromUrl()) {
      // Notify hooks (e.g. useSongs) that helper config changed so they reload
      window.dispatchEvent(new Event('melodiq_settings_updated'));
    }
  }, []);

  return (
    <SettingsContext.Provider
      value={{ settings, updateSetting, resetSettings, applyRemoteSettings, saveSettings }}
    >
      {children}
    </SettingsContext.Provider>
  );
};
