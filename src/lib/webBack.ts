/**
 * The browser's back button and gesture in the web app [ID: LIB-WEB-BACK]
 *
 * The Android app gets a `backButton` event (`App.tsx`). A browser only walks its history, so while
 * a dialog is open or the header arrow leads somewhere inside a game, one extra history entry (the
 * marker) lies on top of the page's own. Back then leaves the marker, not the page, and does what it
 * does in the app: close the top dialog, or what the header arrow does. The marker has the address
 * and the router state of the entry below, so the router never hears of the step between the two.
 */
import { runBackHandlers } from './backButton';
import { closeTopModal, findOpenModal } from './backNavigation';

/** `history.state` flag: the extra entry. */
const MARKER = 'lggBack';
/** Flag: this entry was left through the header arrow's action; back must not return to it. */
const LEFT = 'lggLeft';
/** Flag for entries a page pushes itself for its sub views: there back needs no help. */
export const OWN_ENTRY = 'lggOwnEntry';

/** A menu that opens a dialog closes first; without the wait the marker would go and come back. */
export const MARKER_REMOVE_MS = 100;

type EntryState = Record<string, unknown>;

export interface WebBackOptions {
  /** Is an action registered for the header arrow? */
  homeActionPresent: () => boolean;
  /** What the header arrow does. */
  runHeaderArrow: () => void;
}

export interface WebBack {
  /** Adds or removes the marker; call it when the page or the header arrow changed. */
  sync: () => void;
  dispose: () => void;
}

/** Set while `installWebBack` is active. */
let handlePopState: ((event: PopStateEvent) => void) | null = null;

/**
 * Call once before the router exists: browsers run `popstate` listeners in the order they were added
 * (`capture` makes no difference), and the router must not see the steps from and to the marker.
 */
export function claimPopState(): void {
  window.addEventListener('popstate', (event) => handlePopState?.(event));
}

const entryState = (): EntryState => (window.history.state as EntryState | null) ?? {};
const entryIndex = (): number => {
  const { idx } = entryState(); // set by React Router
  return typeof idx === 'number' ? idx : 0;
};
const setFlag = (flag: string, on: boolean) =>
  window.history.replaceState({ ...entryState(), [flag]: on || undefined }, '');

/** `history.back()` for a page that leaves its own entry, also when the marker lies on top. */
export function leaveOwnEntry(): void {
  window.history.go(entryState()[MARKER] ? -2 : -1);
}

/** A replacing navigation of the same page (a new query); keeps what the page noted in its own entry. */
export function replaceOwnEntry(navigate: () => void): void {
  const before = entryState();
  navigate();
  if (!before[OWN_ENTRY]) return;
  window.history.replaceState({ ...before, [MARKER]: undefined, ...entryState() }, '');
}

/** Set while `installWebBack` is active. */
let offMarker: ((then: () => void) => void) | null = null;

/**
 * A replacing navigation to another page. On the marker it would replace only the marker, and back
 * would show the page that was meant to be gone; so it leaves the marker first (#2364).
 */
export function replacePage(navigate: () => void): void {
  if (offMarker && entryState()[MARKER]) offMarker(navigate);
  else navigate();
}

export function installWebBack({ homeActionPresent, runHeaderArrow }: WebBackOptions): WebBack {
  /** The marker we stand on. */
  let marker: { key: unknown; href: string } | null = null;
  /** Where we were before a `popstate`. */
  let last = { index: entryIndex(), href: window.location.href };
  /** Our own `history` calls whose `popstate` nobody else needs. */
  let ownSteps = 0;
  /** What `replacePage` does once the marker is left. */
  let afterStep: (() => void) | null = null;
  /** Back is stepping over a left entry; the address it came from. */
  let steppingFrom: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Settings pages are addresses of their own: the history already leads where the arrow leads.
  const arrowArmed = () => {
    const state = entryState();
    if (state[OWN_ENTRY] || state[LEFT]) return false;
    return homeActionPresent() && !window.location.pathname.startsWith('/settings');
  };
  const wanted = () => findOpenModal() !== null || arrowArmed();

  const remove = () => {
    if (ownSteps > 0 || !entryState()[MARKER] || wanted()) return;
    ownSteps++;
    window.history.back();
  };

  const leaveMarker = (then: () => void) => {
    afterStep = then;
    if (ownSteps > 0) return; // `remove` is leaving it already
    ownSteps++;
    window.history.back();
  };

  const sync = () => {
    if (ownSteps > 0) return; // its `popstate` syncs
    clearTimeout(timer);
    if (wanted() && !entryState()[MARKER]) {
      window.history.pushState({ ...entryState(), [MARKER]: true }, '', window.location.href);
    }
    const onMarker = entryState()[MARKER] === true;
    marker = onMarker ? { key: entryState().key, href: window.location.href } : null;
    last = { index: entryIndex(), href: window.location.href };
    if (onMarker && !wanted()) timer = setTimeout(remove, MARKER_REMOVE_MS);
  };

  /** Back was pressed on the marker; the page's own entry is the current one now. */
  const pressed = () => {
    marker = null;
    if (findOpenModal()) {
      closeTopModal();
      sync(); // a dialog that must be answered stays open
      return;
    }
    if (!arrowArmed()) {
      window.history.back(); // what the marker was for has just gone
      return;
    }
    const { href } = window.location;
    setFlag(LEFT, true);
    if (!runBackHandlers()) runHeaderArrow();
    if (window.location.href !== href) return; // another page: its effect syncs
    setFlag(LEFT, false);
    timer = setTimeout(sync); // after React has applied the action
  };

  const onPopState = (event: PopStateEvent) => {
    const state = entryState();
    if (ownSteps > 0) {
      ownSteps--;
      event.stopImmediatePropagation();
      const then = afterStep;
      afterStep = null;
      if (state[MARKER]) {
        // A page opened between our `back()` and this event: return to it
        ownSteps++;
        window.history.forward();
      } else if (then) {
        then(); // another page: its effect syncs
      } else {
        sync();
      }
      return;
    }
    const { href } = window.location;
    if (marker && !state[MARKER] && state.key === marker.key && href === marker.href) {
      event.stopImmediatePropagation();
      pressed();
      return;
    }
    const canStep = entryIndex() > 0 && entryIndex() < last.index;
    const sameAgain = steppingFrom === href;
    if (canStep && (state[LEFT] || sameAgain)) {
      event.stopImmediatePropagation();
      steppingFrom = sameAgain ? null : last.href;
      window.history.back();
      return;
    }
    steppingFrom = null; // the router shows the page, its effect syncs
  };

  // MUI hangs its dialogs, menus and drawers below <body>; one that stays mounted turns `aria-hidden`.
  const observer = new MutationObserver((records) => {
    for (const { addedNodes } of records) addedNodes.forEach(watchAttributes);
    sync();
  });
  function watchAttributes(node: Node) {
    if (node instanceof HTMLElement && node.classList.contains('MuiModal-root')) {
      observer.observe(node, { attributes: true, attributeFilter: ['aria-hidden'] });
    }
  }
  observer.observe(document.body, { childList: true });
  document.body.childNodes.forEach(watchAttributes);

  handlePopState = onPopState;
  offMarker = leaveMarker;
  sync();

  return {
    sync,
    dispose: () => {
      clearTimeout(timer);
      observer.disconnect();
      if (handlePopState === onPopState) handlePopState = null;
      if (offMarker === leaveMarker) offMarker = null;
    },
  };
}
