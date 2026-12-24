/** Opens the "Report a problem" dialog (`FeedbackDialog`, mounted in `MainLayout`) over the current page. */
export const FEEDBACK_OPEN_EVENT = 'feedback:open';

export const openFeedback = (): void => {
  window.dispatchEvent(new Event(FEEDBACK_OPEN_EVENT));
};
