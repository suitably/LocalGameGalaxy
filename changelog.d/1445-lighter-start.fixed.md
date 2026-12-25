en: The app starts faster: the online-room code loads only when it is needed.
de: Die App startet schneller: Der Code für Online-Räume lädt erst, wenn er gebraucht wird.

- **App start without the MQTT client** (#1445): the settings provider imports the BroadcastChannel hook directly (new sub-entry `sync/useMultiChannelSync`), and the app update asks for an open party room only once a new build waits.
