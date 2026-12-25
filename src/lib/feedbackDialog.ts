import type { ReportDraft } from './feedbackReport';

/** Opens the "Report a problem" dialog (`FeedbackDialog`, mounted in `MainLayout`) over the current page. */
export const FEEDBACK_OPEN_EVENT = 'feedback:open';

export const openFeedback = (): void => {
  window.dispatchEvent(new Event(FEEDBACK_OPEN_EVENT));
};

/** Opens it with a filled-in report. `false` when no dialog is mounted (screens without the layout). */
export const openFeedbackWith = (draft: ReportDraft): boolean =>
  !window.dispatchEvent(new CustomEvent(FEEDBACK_OPEN_EVENT, { detail: draft, cancelable: true }));

/** The filled-in report of an open event, if it brings one. */
export const feedbackDraftOf = (event: Event): ReportDraft | null =>
  event instanceof CustomEvent ? ((event.detail as ReportDraft | null) ?? null) : null;
