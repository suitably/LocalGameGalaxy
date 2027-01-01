/**
 * What a deal needs so that it is not decided before anybody could play [ID: GAME-WEREWOLF-SETUP-RULES]
 */

/** One device and party room. */
export const MIN_PLAYERS = 4;
/** One device. */
export const MAX_PLAYERS = 30;

/** The pack wins as soon as it matches the others, so it has to start smaller than half the table. */
export const maxWerewolves = (playerCount: number): number =>
  Math.max(1, Math.ceil(playerCount / 2) - 1);

/** A stored count, cut to what this table allows. Kept as it is while players are still missing. */
export const fitWerewolves = (stored: number, playerCount: number): number =>
  playerCount < MIN_PLAYERS ? stored : Math.min(Math.max(1, stored), maxWerewolves(playerCount));

/** Whether the pack could match the others in the first night: the Wolfdog may still join it. */
export const packCanMatchOthers = (
  werewolves: number,
  hasWolfdog: boolean,
  playerCount: number,
): boolean => {
  const pack = werewolves + (hasWolfdog ? 1 : 0);
  return pack >= playerCount - pack;
};
