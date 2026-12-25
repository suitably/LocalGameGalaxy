/**
 * Who is dragging which widget right now [ID: LOGIC-TABLETOP-HELD-DRAGS]
 *
 * A drag arrives as many `MOVE_WIDGET`s with one gesture id. Its path may cross a hidden zone or
 * end in one, where the sender may not touch the widget any more: without this the piece would
 * stop at the zone's edge. The host tracks accepted moves per sender, a phone its own.
 */
import type { TabletopAction } from './tabletopReducer';
import type { TabletopWidget } from './types';
import { touchedIds } from './touchedWidgets';

interface HeldDrag {
  sender: string;
  gesture: string;
}

/** The widget an action drags and the drag's gesture id, if it belongs to a drag. */
function dragOf(action: TabletopAction): { id: string; gesture: string } | null {
  if (action.type === 'MOVE_WIDGET' && action.payload.gesture)
    return { id: action.payload.id, gesture: action.payload.gesture };
  if (action.type === 'SNAP_TO_HOLDER' && action.payload.gesture)
    return { id: action.payload.widgetId, gesture: action.payload.gesture };
  return null;
}

export class HeldDrags {
  private readonly held = new Map<string, HeldDrag>();

  /** Whether the action goes on with a drag whose earlier moves by the same sender counted. */
  continues(sender: string, action: TabletopAction): boolean {
    const drag = dragOf(action);
    const held = drag && this.held.get(drag.id);
    return Boolean(held) && held!.sender === sender && held!.gesture === drag!.gesture;
  }

  /** Records an applied action: anything but a drag move ends the drags of the widgets it touches. */
  note(sender: string, action: TabletopAction, widgets: Record<string, TabletopWidget>): void {
    for (const id of touchedIds(action, widgets).ids) this.held.delete(id);
    const drag = action.type === 'MOVE_WIDGET' ? dragOf(action) : null;
    if (drag) this.held.set(drag.id, { sender, gesture: drag.gesture });
  }
}
