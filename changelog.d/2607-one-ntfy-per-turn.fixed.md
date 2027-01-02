en: **Games over days:** with a push relay, "It's your turn" arrives once in the ntfy app instead of twice.
de: **Spiele über Tage:** Mit einem Push-Relay kommt „Du bist dran“ in der ntfy-App nur noch einmal statt doppelt an.

- **One ntfy message per turn** (#2607): the relay already publishes to the next player's ntfy topic, and the sending device published there again. It now reads the relay's answer and publishes itself only when the relay did not reach that topic. The relay's `/notify` answer names its ntfy server (`ntfyServer`).
