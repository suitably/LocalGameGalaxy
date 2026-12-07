import { createContext, useContext, useEffect, useRef } from 'react';

/**
 * Playback that goes on behind the page on screen [ID: CTX-BACKGROUND-PLAYER]
 *
 * A keep-alive game (`KeepAliveGames`) that keeps playing while it is hidden registers what
 * plays and its controls here; the header shows them (`BackgroundPlayerButton`, #890). Shared
 * code must not import a game, so the game fills this slot itself.
 */
export interface BackgroundPlayerInfo {
  /** The registering game's catalogue id; one entry per game. */
  id: string;
  /** Name of the game, shown on the "open" button. */
  source: string;
  title: string;
  subtitle?: string;
  isPlaying: boolean;
  /** Short status line under the title, e.g. that the game waits on its own screen (#913). */
  notice?: string;
  /** Path (with query) that brings the game back on screen. */
  path: string;
}

export interface BackgroundPlayerControls {
  onTogglePlay: () => void;
  onNext?: () => void;
}

export type BackgroundPlayer = BackgroundPlayerInfo & BackgroundPlayerControls;

/** `info` with its current controls, or null to remove the entry of game `id`. */
export type RegisterBackgroundPlayer = (id: string, player: BackgroundPlayer | null) => void;

/** The slot after game `id` set (`player`) or removed (null) its entry; other games' entries stay. */
export function nextBackgroundPlayer(
  current: BackgroundPlayer | null,
  id: string,
  player: BackgroundPlayer | null,
): BackgroundPlayer | null {
  if (player) return player;
  return current?.id === id ? null : current;
}

export const BackgroundPlayerContext = createContext<BackgroundPlayer | null>(null);

/** No provider (a game rendered alone, e.g. in a test): registering does nothing. */
export const BackgroundPlayerRegisterContext = createContext<RegisterBackgroundPlayer>(() => {});

/** What plays behind the page on screen, or null. */
export const useBackgroundPlayer = (): BackgroundPlayer | null =>
  useContext(BackgroundPlayerContext);

/** The entry of game `id`; its controls call whatever `controls.current` holds when used. */
export function backgroundPlayerEntry(
  id: string,
  info: Omit<BackgroundPlayerInfo, 'id'>,
  controls: { readonly current: BackgroundPlayerControls },
  hasNext: boolean,
): BackgroundPlayer {
  return {
    ...info,
    id,
    onTogglePlay: () => controls.current.onTogglePlay(),
    onNext: hasNext ? () => controls.current.onNext?.() : undefined,
  };
}

/**
 * Registers `info` while it is not null and removes it on null and on unmount. The controls
 * may change on every render: the registered ones always call the latest.
 */
export function useRegisterBackgroundPlayer(
  id: string,
  info: Omit<BackgroundPlayerInfo, 'id'> | null,
  controls: BackgroundPlayerControls,
): void {
  const register = useContext(BackgroundPlayerRegisterContext);
  const controlsRef = useRef(controls);
  useEffect(() => {
    controlsRef.current = controls;
  });

  const shown = info !== null;
  const { source = '', title = '', subtitle, isPlaying = false, notice, path = '/' } = info ?? {};
  const hasNext = Boolean(controls.onNext);

  useEffect(() => {
    if (!shown) return;
    register(
      id,
      backgroundPlayerEntry(
        id,
        { source, title, subtitle, isPlaying, notice, path },
        controlsRef,
        hasNext,
      ),
    );
  }, [register, id, shown, source, title, subtitle, isPlaying, notice, path, hasNext]);

  useEffect(() => {
    if (!shown) return;
    return () => register(id, null);
  }, [register, id, shown]);
}
