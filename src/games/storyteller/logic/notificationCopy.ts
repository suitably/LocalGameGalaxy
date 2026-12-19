/** Storyteller's own notification texts [ID: LOGIC-STORYTELLER-NOTIFICATION-COPY] */
import i18n from '../../../lib/i18n';
import type { NotificationCopy } from '../../../lib/notifications/notificationTypes';

export const storytellerNotificationCopy: NotificationCopy = {
  gameName: () => i18n.t('storyteller.title', 'Geschichtenschreiber') as string,
  turnBody: (actor) =>
    actor
      ? (i18n.t('notifications.turnBodyStoryWithActor', {
          actor,
          defaultValue: `${actor} hat den Abschnitt beendet. Du bist jetzt am Zug!`,
        }) as string)
      : (i18n.t('notifications.turnBodyStoryGeneric', {
          defaultValue: 'Die Geschichte geht weiter – schreibe deinen Teil!',
        }) as string),
};
