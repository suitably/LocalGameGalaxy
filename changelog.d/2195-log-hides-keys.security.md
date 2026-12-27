en: Your server no longer writes access keys into its log, so you can share the log when you ask for help.
de: Dein Server schreibt keine Zugangsschlüssel mehr in sein Protokoll; du kannst es also teilen, wenn du Hilfe suchst.

- **The server log hides keys** (#2195): the request log printed media addresses with the caller's key, and every start printed the master token. The log now shows `[hidden]` for `token`, `code`, `apiKey` and `participant` in addresses, and the token only on the first start. Logs written before still contain keys: do not share them.
