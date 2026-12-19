/** GuessArt's own notification texts [ID: LOGIC-GUESSART-NOTIFICATION-COPY] */
import i18n from '../../../lib/i18n';
import type { NotificationCopy } from '../../../lib/notifications/notificationTypes';

export const guessartNotificationCopy: NotificationCopy = {
  gameName: () => i18n.t('guessart.title', 'GuessArt') as string,
};
