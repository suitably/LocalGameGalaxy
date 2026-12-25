/** When a new build may reload the page [ID: LOGIC-UPDATE-POLICY] */

export interface UpdateMoment {
  /** The start page is on screen. */
  onHub: boolean;
  /** A screen nobody operates: the TV view of a game or the TV app's start page. */
  onScreen: boolean;
  /** An open party room or a game that keeps running behind the hub. */
  sessionBehind: boolean;
  /** A dialog, sheet or menu is open. */
  modalOpen: boolean;
}

/**
 * `load`: nothing gets lost, reload. `tell`: the user decides. `wait`: say nothing; the build is
 * loaded on the hub later, at the latest when the app is opened again.
 */
export type UpdateStep = 'load' | 'tell' | 'wait';

export function updateStep(moment: UpdateMoment): UpdateStep {
  if (moment.onScreen) return 'wait';
  if (!moment.onHub || moment.sessionBehind) return 'tell';
  return moment.modalOpen ? 'wait' : 'load';
}
