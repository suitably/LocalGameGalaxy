en: **Notifications:** an own push relay now sends "your turn" as urgent, so phones saving power get it sooner.
de: **Benachrichtigungen:** Ein eigenes Push-Relay meldet „Du bist dran“ jetzt als dringend, auch im Stromsparmodus.

- **Push relay sends `Urgency: high` like the app's own worker** (#2601): Web Push existed twice. The shared part of the relay's `webpush.ts` is now generated from `cloudflare/webPush.ts` (`npm run sync:push-relay`), and `check:hygiene` fails when the two differ. An own relay needs the new code (`server/cloudflare-push-relay/README.md`, "How to Update"). The app's worker now also refuses a push endpoint on another port, as the relay did.
