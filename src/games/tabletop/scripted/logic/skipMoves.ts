/**
 * What a scripted game does for a player who is away [ID: LOGIC-TABLETOP-SCRIPT-SKIP]
 *
 * The host's skip (#1247) plays the most passive legal move for the seat, chosen from that
 * seat's own view: pass, draw or take where the rules allow it, else the first allowed card.
 * Nobody, the host included, is shown the hand.
 */
import type { ScriptMove, ScriptView } from './scriptTypes';

/** Buttons that only get the turn over with, most passive first. */
const PASSIVE = [
  'pass',
  'skip',
  'penalty',
  'take',
  'draw',
  'drawStock',
  'discard',
  'seen',
  'endTurn',
  'done',
  'keep',
  'hand',
  'declare',
  'wish',
];
/** Choices that change the game for everyone: only when nothing else is allowed. */
const LAST_RESORT = ['knock', 'cabo', 'swapAll', 'newMiddle', 'transfer', 'takeDiscard'];

/** Moves to try in this order; the script accepts or refuses each. */
export function skipCandidates(view: ScriptView): ScriptMove[] {
  const button = (id: string): ScriptMove[] =>
    view.actions.filter((a) => a.id === id).map((a) => ({ kind: 'action', id, arg: a.arg }));
  const slots: ScriptMove[] = view.slotTargets.map((ref) => ({ kind: 'slot', ...ref }));
  const moves = [...PASSIVE.flatMap(button), ...slots];
  if (view.select !== 'none') {
    const targets = view.targets.length > 0 ? view.targets : [undefined];
    for (const card of view.hand) {
      for (const target of targets) moves.push({ kind: 'cards', cards: [card], target });
    }
    // Cards given back or put away two at a time.
    if (view.select === 'many') {
      view.hand.forEach((card, i) => {
        for (const other of view.hand.slice(i + 1)) {
          moves.push({ kind: 'cards', cards: [card, other] });
        }
      });
    }
  }
  return [...moves, ...LAST_RESORT.flatMap(button)];
}
