import type { Player, PlayerPowerState } from '../types';
import type { NightActionOf, NightHandler } from './types';

type Handler<K extends NightActionOf['type']> = NightHandler<NightActionOf<K>>;

export const handleProtect: Handler<'PROTECT'> = (draft, nightAction, role, state) => {
  // Guardian or Survivor protects
  draft.players = draft.players.map((p) => {
    const targetId = nightAction.targetId || (p.role === 'SURVIVOR' ? p.id : null);
    const selfProtect = p.role === 'SURVIVOR' && nightAction.targetId === '';
    if (p.id !== targetId && !selfProtect) return p;
    return {
      ...p,
      powerState: {
        ...p.powerState,
        ...(p.id === targetId ? { isProtected: true } : {}),
        ...(selfProtect ? { protectionsLeft: (p.powerState.protectionsLeft || 0) - 1 } : {}),
      },
    };
  });
  if (role !== 'GUARDIAN') return;
  const lastProtected = { id: nightAction.targetId, round: state.round };
  draft.players = draft.players.map((p) =>
    p.role === 'GUARDIAN' ? { ...p, powerState: { ...p.powerState, lastProtected } } : p,
  );
};

export const handleLinkLovers: Handler<'LINK_LOVERS'> = (draft, nightAction) => {
  // Cupid links players - supports multiple links now
  if (!nightAction.targetIds || nightAction.targetIds.length !== 2) return;
  const [id1, id2] = nightAction.targetIds;
  draft.players = draft.players.map((p) => {
    if (p.id === id1) {
      const current = p.powerState.loverIds || [];
      if (!current.includes(id2)) {
        return { ...p, powerState: { ...p.powerState, loverIds: [...current, id2] } };
      }
    }
    if (p.id === id2) {
      const current = p.powerState.loverIds || [];
      if (!current.includes(id1)) {
        return { ...p, powerState: { ...p.powerState, loverIds: [...current, id1] } };
      }
    }
    return p;
  });
};

export const handleGiveEgg: Handler<'GIVE_EGG'> = (draft, nightAction) => {
  draft.players = draft.players.map((p) =>
    nightAction.targetIds?.includes(p.id)
      ? { ...p, powerState: { ...p.powerState, hasEgg: true } }
      : p,
  );
};

export const handleChooseCamp: Handler<'CHOOSE_CAMP'> = (draft, nightAction, role) => {
  draft.players = draft.players.map((p) =>
    p.role === role ? { ...p, powerState: { ...p.powerState, chosenCamp: nightAction.camp } } : p,
  );
};

export const handleOil: Handler<'OIL'> = (draft, nightAction) => {
  draft.players = draft.players.map((p) =>
    nightAction.targetIds?.includes(p.id)
      ? { ...p, powerState: { ...p.powerState, isOiled: true } }
      : p,
  );
};

export const handleStealRole: Handler<'STEAL_ROLE'> = (draft, nightAction, role, state) => {
  // Thief (or a custom role with this ability) steals a role
  const thief = state.players.find((p) => p.role === role);
  const victim = state.players.find((p) => p.id === nightAction.targetId);
  if (!thief || !victim) return;

  // Cupid links people, not roles: a couple stays linked both ways when a role changes hands
  const keptLink = ({ powerState: { loverIds } }: Player): PlayerPowerState =>
    loverIds ? { loverIds } : {};

  draft.players = draft.players.map((p) => {
    if (p.id === thief.id) {
      // Thief takes victim's role and initializes fresh power state
      const newRole = victim.role || 'VILLAGER';
      let newPowerState: PlayerPowerState = {};

      // Initialize power state for the stolen role
      if (newRole === 'WITCH') {
        newPowerState = { hasHealPotion: true, hasKillPotion: true };
      } else if (newRole === 'SURVIVOR') {
        newPowerState = { protectionsLeft: 2 };
      } else if (newRole === 'WISE') {
        newPowerState = { canSurviveWerewolf: true };
      } else if (newRole === 'BLACK_WEREWOLF') {
        newPowerState = { hasInfected: true };
      }

      return { ...p, role: newRole, powerState: { ...newPowerState, ...keptLink(p) } };
    }
    if (p.id === victim.id) {
      // Victim becomes Villager (or just loses role)
      return { ...p, role: 'VILLAGER', powerState: keptLink(p) };
    }
    return p;
  });
};

export const handleCurse: Handler<'CURSE'> = (draft, nightAction) => {
  // Black Cat curses a player - they get an extra vote against them
  draft.players = draft.players.map((p) =>
    p.id === nightAction.targetId ? { ...p, powerState: { ...p.powerState, isCursed: true } } : p,
  );
};

export const handleSleep: Handler<'SLEEP'> = (draft, nightAction) => {
  // Dorfmatratze chooses where to sleep
  draft.players = draft.players.map((p) =>
    p.role === 'DORFMATRATZE'
      ? { ...p, powerState: { ...p.powerState, sleepingAt: nightAction.targetId } }
      : p,
  );
};
