/** Storyteller's own notification texts [ID: LOGIC-STORYTELLER-NOTIFICATION-COPY] */
import i18n from '../../../lib/i18n';
import type { NotificationCopy } from '../../../lib/notifications/notificationTypes';

export const storytellerNotificationCopy: NotificationCopy = {
  gameName: () => i18n.t('storyteller.title') as string,
  turnBody: (actor) =>
    actor
      ? (i18n.t('notifications.turnBodyStoryWithActor', { actor }) as string)
      : (i18n.t('notifications.turnBodyStoryGeneric') as string),
};
