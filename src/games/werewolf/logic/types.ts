export type RoleAlignment = 'VILLAGER' | 'WEREWOLF' | 'NEUTRAL';

export interface Ability {
  type: NightAction['type'];
  usesPerGame?: number;
  usesPerNight?: number;
  timing: 'FIRST_NIGHT' | 'EVERY_NIGHT' | 'ROUND_NUMBER';
  roundNumber?: number;
  targetCount: number;
}

export interface RoleDefinition {
  id: string;
  name: string;
  description: string;
  icon: string;
  alignment: RoleAlignment;
  abilities: Ability[];
  isCustom?: boolean;
  narratorText?: string;
  inheritsFrom?: string;
}

export type Role =
  | 'VILLAGER'
  | 'WITCH'
  | 'SEER'
  | 'CUPID'
  | 'LITTLE_GIRL'
  | 'DETECTIVE'
  | 'GUARDIAN'
  | 'BLACK_CAT'
  | 'HUNTER'
  | 'WISE'
  | 'WEREWOLF'
  | 'BLACK_WEREWOLF'
  | 'WHITE_WEREWOLF'
  | 'ANGEL'
  | 'EASTER_BUNNY'
  | 'WOLFDOG'
  | 'RIPPER'
  | 'SURVIVOR'
  | 'PYROMANIAC'
  | 'THIEF'
  | 'DORFMATRATZE'
  | string; // Support for custom role IDs

export type PlayerId = string;

export interface PlayerPowerState {
  // Witch
  hasHealPotion?: boolean;
  hasKillPotion?: boolean;
  isDeadSoon?: boolean;
  // Survivor
  protectionsLeft?: number;
  isProtectedBySurvivor?: boolean;
  // Wise
  canSurviveWerewolf?: boolean;
  isProtectedByWise?: boolean;
  // Black Werewolf
  hasInfected?: boolean;
  isInfected?: boolean;
  // Pyromaniac
  isOiled?: boolean;
  wasOiled?: boolean;
  // Easter Bunny
  hasEgg?: boolean;
  eggCount?: number;
  // Cupid
  loverIds?: PlayerId[];
  // Guardian
  isProtectedByGuardian?: boolean;
  // Voting
  isDoubleVoted?: boolean;
  isCursed?: boolean;
  // Wolfdog
  chosenCamp?: 'VILLAGER' | 'WEREWOLF';
  // Hunter
  hasShot?: boolean;
  // Dorfmatratze
  sleepingAt?: PlayerId;
  /** Custom and edited roles: uses in this game by position in the role's `abilities`; missing = none. */
  abilityUses?: Record<number, number>;
  // Unified protection flag (set by Guardian, Survivor, etc. for night resolution)
  isProtected?: boolean;
}

export type NightAction =
  | { type: 'KILL'; targetId: string }
  | { type: 'HEAL'; targetId: string }
  | { type: 'PROTECT'; targetId: string }
  | { type: 'INFECT'; targetId: string }
  | { type: 'LINK_LOVERS'; targetIds: [string, string] }
  | { type: 'CHECK_ROLE'; targetId: string }
  | { type: 'COMPARE_CAMPS'; targetIds: [string, string] }
  | { type: 'OIL'; targetIds: string[] }
  | { type: 'BURN' }
  | { type: 'GIVE_EGG'; targetIds: string[] }
  | { type: 'CHOOSE_CAMP'; camp: 'VILLAGER' | 'WEREWOLF' }
  | { type: 'STEAL_ROLE'; targetId: string }
  | { type: 'PEEK' }
  | { type: 'CURSE'; targetId: string }
  | { type: 'SLEEP'; targetId: string }
  | { type: 'SURVIVE' }
  | { type: 'NONE' };

export interface NightDecision {
  role: Role;
  action: NightAction;
}

/** The night turn on one device, kept in the saved game so a reload does not call the roles again. */
export interface NightTurn {
  /** The role called last; its turn lasts until it is done, even if its action takes it off the list. */
  role: Role;
  done: boolean;
  /** Custom roles: positions of the abilities already used in this turn. */
  usedAbilities?: number[];
}

export interface Player {
  id: PlayerId;
  name: string;
  role: Role | null;
  isAlive: boolean;
  needsToAct: boolean;
  powerState: PlayerPowerState;
}

export type Action =
  | { type: 'ADD_PLAYER'; name: string }
  | { type: 'REMOVE_PLAYER'; id: PlayerId }
  | { type: 'RENAME_PLAYER'; id: PlayerId; name: string }
  | { type: 'CLEAR_ALL_PLAYERS' }
  | { type: 'START_GAME'; roles: Role[] }
  | { type: 'NEXT_PHASE' }
  | { type: 'KILL_PLAYER'; id: PlayerId }
  | { type: 'RESET_GAME' }
  | { type: 'RESTORE_STATE'; state: GameState }
  | { type: 'SAVE_CUSTOM_ROLES'; roles: RoleDefinition[] }
  /** `ability`: set on the first action of a custom role's ability, so several targets are one use. */
  | { type: 'NIGHT_ACTION'; action: NightAction; role: Role; ability?: number }
  | { type: 'NIGHT_TURN'; turn: NightTurn }
  | { type: 'HUNTER_SHOT'; targetId: string };

export type GamePhase =
  'SETUP' | 'ROLE_REVEAL' | 'NIGHT' | 'DAY' | 'VOTING' | 'HUNTER_SHOT' | 'GAME_OVER';

export interface GameState {
  players: Player[];
  phase: GamePhase;
  round: number;
  currentTurnPlayerId: PlayerId | null;
  nightActionLog: string[];
  nightDecisions: NightDecision[];
  /** Missing until the first role has acted or passed, and in games saved before #1403. */
  nightTurn?: NightTurn;
  winner:
    | 'VILLAGERS'
    | 'WEREWOLVES'
    | 'WHITE_WEREWOLF'
    | 'LOVERS'
    | 'ANGEL'
    | 'RIPPER'
    | 'SURVIVOR'
    | 'PYROMANIAC'
    | 'EASTER_BUNNY'
    | 'NOBODY'
    | null;
  enabledRoles: Role[];
  customRoles: RoleDefinition[];
  pendingHunterIds: string[];
  nextPhaseAfterShot: GamePhase | null;
}

export const INITIAL_STATE: GameState = {
  players: [],
  phase: 'SETUP',
  round: 0,
  currentTurnPlayerId: null,
  nightActionLog: [],
  nightDecisions: [],
  winner: null,
  enabledRoles: ['VILLAGER', 'WEREWOLF', 'SEER', 'WITCH', 'HUNTER'], // Default basic roles
  customRoles: [],
  pendingHunterIds: [],
  nextPhaseAfterShot: null,
};

// Modular phase configuration - easily change game flow order here
export const GAME_PHASES: GamePhase[] = ['SETUP', 'ROLE_REVEAL', 'NIGHT', 'DAY'];

// Get next phase in the game flow
export const getNextPhase = (current: GamePhase): { phase: GamePhase; incrementRound: boolean } => {
  switch (current) {
    case 'SETUP':
      return { phase: 'ROLE_REVEAL', incrementRound: false };
    case 'ROLE_REVEAL':
      return { phase: 'NIGHT', incrementRound: true }; // Round 1 starts
    case 'NIGHT':
      return { phase: 'DAY', incrementRound: false };
    case 'DAY':
      return { phase: 'VOTING', incrementRound: false };
    case 'VOTING':
      return { phase: 'NIGHT', incrementRound: true }; // New round
    default:
      return { phase: current, incrementRound: false };
  }
};
