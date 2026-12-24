import type { ReactNode } from 'react';
import type { SxProps, Theme } from '@mui/material';

export interface LobbyPlayerItem {
  name: string;
  isRemote?: boolean;
  /** Set when somebody typed a default name ("Player 1") on purpose, so it is no placeholder. */
  typed?: boolean;
  /** Player of a running game behind this entry; kept when the name changes, never stored. */
  id?: string;
}

export interface UseLobbyPlayersOptions {
  /**
   * LocalStorage key to persist player names across reloads.
   */
  storageKey: string;
  /**
   * Initial default players if no saved players exist.
   * Can be strings or LobbyPlayerItem objects.
   */
  defaultPlayers?: (string | LobbyPlayerItem)[];
  /**
   * Minimum required players (default: 2).
   */
  minPlayers?: number;
  /**
   * Optional maximum number of players.
   */
  maxPlayers?: number;
  /**
   * Optional legacy storage keys to migrate from if storageKey is empty.
   */
  legacyStorageKeys?: string[];
  /**
   * Use the player list all games on this device share (`STORAGE_KEYS.LOCAL_ROSTER`).
   * `storageKey` and `legacyStorageKeys` are then only read, to take over the game's old list,
   * and `storageKey` names the game for its remote flags. Fixed for the lifetime of the hook.
   */
  shared?: boolean;
}

export interface UseLobbyPlayersResult {
  players: LobbyPlayerItem[];
  addPlayer: (name: string, isRemote?: boolean) => boolean;
  removePlayer: (nameOrIndex: string | number) => void;
  /** False when the name is empty or taken. */
  renamePlayer: (index: number, name: string) => boolean;
  togglePlayerRemote: (name: string) => void;
  setPlayers: React.Dispatch<React.SetStateAction<LobbyPlayerItem[]>>;
  hasMinPlayers: boolean;
  canAddMore: boolean;
  minPlayers: number;
  maxPlayers?: number;
}

export interface PlayerManagerCardProps {
  players: LobbyPlayerItem[];
  onAddPlayer: (name: string, isRemote?: boolean) => boolean | void;
  onRemovePlayer: (name: string, index?: number) => void;
  /** Called with a name the card has checked (not empty, not taken). */
  onRenamePlayer: (index: number, name: string) => void;
  onToggleRemote?: (name: string) => void;
  minPlayers?: number;
  maxPlayers?: number;
  title?: string;
  description?: string;
  placeholder?: string;
  cardVariant?: 'elevation' | 'outlined';
  sx?: SxProps<Theme>;
  headerRight?: ReactNode;
}
