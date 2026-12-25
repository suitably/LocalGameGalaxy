en: **Melodiq:** a microphone added during a song is always switched off again after it.
de: **Melodiq:** Ein während des Songs hinzugefügtes Mikrofon wird danach immer wieder ausgeschaltet.

- **Melodiq: singers added mid-song are created once** (#1471): players are built, started and stopped outside React's state updater, which may run twice and then left a second microphone open.
