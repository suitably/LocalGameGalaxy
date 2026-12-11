import type { SettingsState } from '../hooks/settingsContextCore';

/** How a slider hands its value on: every move ('live') or only when released ('release'). */
export type SliderCommitMode = 'live' | 'release';

/** Props shared by the settings sections (host panel and the admin phone's remote dialog). */
export interface SettingsSectionProps {
  settings: Partial<SettingsState>;
  onUpdateSetting: <K extends keyof SettingsState>(key: K, value: SettingsState[K]) => void;
  /** Settings to show; all when omitted. */
  visibleKeys?: readonly (keyof SettingsState)[];
  /** Default 'live'. The remote dialog uses 'release' so dragging does not flood the room. */
  commitMode?: SliderCommitMode;
}

export const isSettingVisible = (
  visibleKeys: readonly (keyof SettingsState)[] | undefined,
  key: keyof SettingsState,
): boolean => !visibleKeys || visibleKeys.includes(key);
