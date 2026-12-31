/**
 * Where a hidden zone may be put [ID: LOGIC-TABLETOP-ZONE-PLACEMENT]
 *
 * #2490: a piece inside the zones of two players is covered for both of them. So a player's zone
 * is never put over another player's zone (also not over a shown one: its owner may cover it again
 * at any time) nor over a covered zone without an owner. Zones that overlap all the same (from a
 * game file, or put there in edit mode) can always be taken apart: only more overlap is refused.
 */
import type { TabletopAction } from './tabletopReducer';
import type { HiddenZone, TabletopGameDefinition } from './types';
import { movedZonePlace, overlapArea, resizeZone, type ZoneRect } from './hiddenZoneLogic';

type Zones = TabletopGameDefinition['hiddenZones'];
export type PlacedZone = Pick<HiddenZone, 'id' | 'ownerSeat' | 'revealed'>;

/** Two zones that must not share a place: of different owners, and one without an owner covers. */
const keepApart = (a: PlacedZone, b: PlacedZone): boolean =>
  a.ownerSeat !== b.ownerSeat && [a, b].every((z) => z.ownerSeat !== undefined || !z.revealed);

/** Whether `zone` may lie at `rect`: over no zone it must keep off, or not more than it does now. */
export function isZonePlaceFree(zones: Zones, zone: PlacedZone, rect: ZoneRect): boolean {
  const stored = zones?.[zone.id];
  const now = stored?.ownerSeat === zone.ownerSeat ? stored : undefined;
  return Object.values(zones ?? {}).every(
    (other) =>
      !keepApart(zone, other) || overlapArea(rect, other) <= (now ? overlapArea(now, other) : 0),
  );
}

/** The zone as an action leaves it, if the action can change its place. */
function zoneAfter(
  action: TabletopAction,
  { hiddenZones, table }: Pick<TabletopGameDefinition, 'table' | 'hiddenZones'>,
): HiddenZone | undefined {
  if (action.type === 'ADD_HIDDEN_ZONE') return action.payload.zone;
  if (
    action.type !== 'MOVE_HIDDEN_ZONE' &&
    action.type !== 'RESIZE_HIDDEN_ZONE' &&
    action.type !== 'UPDATE_HIDDEN_ZONE'
  )
    return undefined;
  const zone = hiddenZones?.[action.payload.id];
  if (!zone) return undefined;
  if (action.type === 'UPDATE_HIDDEN_ZONE')
    return { ...zone, ...action.payload.changes, id: zone.id };
  if (action.type === 'RESIZE_HIDDEN_ZONE')
    return { ...zone, ...resizeZone(table, action.payload) };
  return { ...zone, ...movedZonePlace(table, zone, action.payload.dx, action.payload.dy) };
}

/** Whether an action leaves every zone at a place it may have. */
export function keepsZonesApart(
  action: TabletopAction,
  game: Pick<TabletopGameDefinition, 'table' | 'hiddenZones'>,
): boolean {
  const zone = zoneAfter(action, game);
  return !zone || isZonePlaceFree(game.hiddenZones, zone, zone);
}
