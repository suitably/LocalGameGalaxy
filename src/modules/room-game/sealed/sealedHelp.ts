/**
 * Views for helpers: a player lets one other person see theirs [ID: MODULE-ROOM-SEALED-HELP]
 * (`SealedGame.helpersOf`)
 */
import type { SealChannel } from './sealChannel';
import type { SealedGame, SealedMessageOf } from './sealedMessages';
import type { SeatSealer } from './seatSealer';

/** Host: the helped players' views with their helper. */
function helpedViews<S, A, V>(game: SealedGame<S, A, V>, state: S) {
  const ids = game.playerIds(state);
  return Object.entries(game.helpersOf?.(state) ?? {}).flatMap(([helped, by]) => {
    const seat = ids.indexOf(helped);
    return seat < 0 ? [] : [{ helped, by, view: game.viewFor(state, seat) }];
  });
}

/** Host: the views its own player may see as a helper. */
export const ownHelpedViews = <S, A, V>(
  game: SealedGame<S, A, V>,
  state: S,
  hostId: string,
): Record<string, V> =>
  Object.fromEntries(
    helpedViews(game, state)
      .filter(({ by }) => by === hostId)
      .map(({ helped, view }) => [helped, view]),
  );

/** Host: the views for the helpers on other devices. */
export async function helpBoxes<S, A, V>(
  game: SealedGame<S, A, V>,
  state: S,
  hostId: string,
  seats: SeatSealer,
) {
  const help: NonNullable<SealedMessageOf<'views', A, V>['help']> = {};
  for (const { helped, by, view } of helpedViews(game, state)) {
    if (by === hostId) continue;
    if (!seats.sealing) help[helped] = { by, clear: view };
    else help[helped] = { by, sealed: await seats.sealFor(by, view) };
  }
  return Object.keys(help).length > 0 ? help : undefined;
}

/** Guest: the views it may see as a helper; `missing`: one it has no box for or cannot open. */
export async function openHelp<A, V>(
  msg: SealedMessageOf<'views', A, V>,
  playerId: string,
  channel: SealChannel,
) {
  const helped: Record<string, V> = {};
  let missing = false;
  for (const [id, entry] of Object.entries(msg.help ?? {})) {
    if (entry.by !== playerId) continue;
    const view = entry.clear ?? (entry.sealed ? await channel.openFromHost<V>(entry.sealed) : null);
    if (view) helped[id] = view;
    else missing = true;
  }
  return { helped, missing };
}
