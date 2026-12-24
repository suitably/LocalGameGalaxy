// @vitest-environment happy-dom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from '@mui/material/styles';
import { TvThemeProvider } from '../../../components/common/TvThemeProvider';
import { appTheme } from '../../../lib/theme';
import { tvTheme } from '../../../lib/themeTv';
import { SettingsContext } from '../hooks/settingsContextCore';
import { DEFAULT_SETTINGS } from '../hooks/settingsStorage';
import { QueueContext, readOnlyQueueValue } from '../hooks/queueContext';
import { ScoreBoard } from './ScoreBoard';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('./ScoreBoardQrCode', () => ({ ScoreBoardQrCode: () => null }));

const song = { id: 's1', title: 'Next Song', artist: 'Artist' };
const queue = readOnlyQueueValue([{ id: 'q1', song, addedAt: 0 }] as Parameters<
  typeof readOnlyQueueValue
>[0]);
const settings = {
  settings: { ...DEFAULT_SETTINGS, autoplayNoPlayersDelay: 10 },
  updateSetting: () => {},
  resetSettings: () => {},
  applyRemoteSettings: () => {},
};

/** The score board as the pause overlay shows it: inside the black stage with its white text. */
const board = (passive = false) => (
  <QueueContext.Provider value={queue}>
    <SettingsContext.Provider value={settings}>
      <div style={{ backgroundColor: 'black', color: 'white' }}>
        <ScoreBoard
          players={[]}
          onExit={() => {}}
          onResume={passive ? undefined : () => {}}
          isPassive={passive}
          onMinimize={passive ? () => {} : undefined}
        />
      </div>
    </SettingsContext.Provider>
  </QueueContext.Provider>
);

describe('ScoreBoard text colour (#1277)', () => {
  let container: HTMLElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  const buttonColors = (ui: ReactNode) => {
    act(() => root.render(ui));
    const buttons = [...container.querySelectorAll<HTMLElement>('.MuiButton-colorInherit')];
    return Object.fromEntries(
      buttons.map((button) => [button.textContent, getComputedStyle(button).color]),
    );
  };

  const inScheme = (mode: 'light' | 'dark', ui: ReactNode) => (
    <ThemeProvider theme={appTheme} storageManager={null} defaultMode={mode}>
      {ui}
    </ThemeProvider>
  );

  /** The text colour of a scheme, as a component inside it sees it. */
  const textColor = (mode: 'light' | 'dark') => {
    let color = '';
    const Probe = () => {
      color = useTheme().palette.text.primary;
      return null;
    };
    act(() => root.render(inScheme(mode, <Probe />)));
    return color;
  };

  it.each(['light', 'dark'] as const)('takes the text colour of the %s theme', (mode) => {
    const text = textColor(mode);
    expect(buttonColors(inScheme(mode, board()))).toEqual({
      'melodiq.scoreboard.resume': text,
      'melodiq.scoreboard_main_menu': text,
      'melodiq.scoreboard.cancel_auto_skip': text,
    });
    expect(buttonColors(inScheme(mode, board(true)))).toEqual({
      'melodiq.scoreboard_main_menu': text,
    });
  });

  it('stays light on dark in a TV view while the app is in the light theme', () => {
    const text = tvTheme.palette.text.primary;
    expect(text).not.toBe(textColor('light'));
    const tv = <TvThemeProvider>{board(true)}</TvThemeProvider>;
    expect(buttonColors(inScheme('light', tv))).toEqual({ 'melodiq.scoreboard_main_menu': text });
  });
});
