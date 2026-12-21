import type { GameState, NightAction, NightDecision, Player, Role } from '../types';

/** Mutable working copy of the night state a handler may change. */
export interface NightDraft {
  players: Player[];
  nightActionLog: string[];
  nightDecisions: NightDecision[];
}

export type NightHandler<T extends NightAction = NightAction> = (
  draft: NightDraft,
  action: T,
  role: Role,
  state: GameState,
) => void;

export type NightActionOf<K extends NightAction['type'] = NightAction['type']> = Extract<
  NightAction,
  { type: K }
>;

export type NightHandlerMap = { [K in NightAction['type']]: NightHandler<NightActionOf<K>> };
