import { useState, useEffect } from 'react';
import type { Role, RoleDefinition } from '../logic/types';
import { DEFAULT_ROLES } from '../logic/defaultRoles';
import { fitWerewolves, packCanMatchOthers } from '../logic/setupRules';
import { isWerewolfRole } from '../logic/utils';
import { storage, STORAGE_KEYS } from '../../../lib/storage';

import { isWerewolfSetupSettings } from '../logic/persistedSetup';

export function useWerewolfSetup(
  /** Only the count matters. */
  players: readonly unknown[],
  customRoles: RoleDefinition[],
  onStartGame: (roles: Role[]) => void,
  /** Only these roles can be dealt (room games); others stay saved but unused. */
  allowedRoles?: Role[],
) {
  const [enabledRoles, setEnabledRoles] = useState<Role[]>(() => {
    const parsed = storage.getValidated(
      STORAGE_KEYS.WEREWOLF_SETTINGS,
      isWerewolfSetupSettings,
      null,
    );
    return parsed?.enabledRoles ?? ['WITCH', 'SEER'];
  });
  const [storedWerewolves, setStoredWerewolves] = useState(() => {
    const parsed = storage.getValidated(
      STORAGE_KEYS.WEREWOLF_SETTINGS,
      isWerewolfSetupSettings,
      null,
    );
    return parsed?.numWerewolves ?? 1;
  });

  useEffect(() => {
    storage.setJson(STORAGE_KEYS.WEREWOLF_SETTINGS, {
      enabledRoles,
      numWerewolves: storedWerewolves,
    });
  }, [enabledRoles, storedWerewolves]);

  const numWerewolves = fitWerewolves(storedWerewolves, players.length);
  const setNumWerewolves = (update: (prev: number) => number) =>
    setStoredWerewolves(update(numWerewolves));

  const toggleRole = (role: Role) => {
    setEnabledRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
    );
  };

  // Base werewolves come from the stepper. Older settings may hold one that was ticked while a
  // changed Werewolf had a checkbox (#2246); nobody could untick it now.
  const usableRoles = enabledRoles.filter(
    (role) => role !== 'WEREWOLF' && (!allowedRoles || allowedRoles.includes(role)),
  );
  const allAvailableRoles = [...DEFAULT_ROLES, ...customRoles];
  const selectedWerewolfRolesCount = usableRoles.filter((id) =>
    isWerewolfRole(id, allAvailableRoles),
  ).length;
  const tooManyWerewolves = selectedWerewolfRolesCount > numWerewolves;
  // Villagers are added automatically; base werewolves fill up to numWerewolves.
  const baseWerewolvesToAdd = Math.max(0, numWerewolves - selectedWerewolfRolesCount);
  // With too many wolf roles the other alert already says what to do.
  const packMatchesOthers =
    !tooManyWerewolves &&
    players.length > 0 &&
    packCanMatchOthers(numWerewolves, usableRoles.includes('WOLFDOG'), players.length);
  const totalRolesCount = usableRoles.length + baseWerewolvesToAdd;
  const tooManyRoles = totalRolesCount > players.length && players.length > 0;

  const handleStart = () => {
    const roles: Role[] = [...usableRoles];
    for (let i = 0; i < baseWerewolvesToAdd; i++) roles.push('WEREWOLF');
    while (roles.length < players.length) roles.push('VILLAGER');
    onStartGame(roles.slice(0, players.length));
  };

  return {
    enabledRoles,
    numWerewolves,
    setNumWerewolves,
    toggleRole,
    handleStart,
    tooManyRoles,
    tooManyWerewolves,
    packMatchesOthers,
  };
}
