## 2027-01-01 — Android app: every save button saves, #2558 (Claude Code)

- [architecture](../tech/architecture.md): `src/lib/saveTextFile.ts` is now `src/lib/saveFile.ts` and takes any file; new `src/hooks/useSaveFile.ts` (message when saving fails, links to files of the companion server).
- [deployment](../tech/deployment.md): `SaveFilePlugin.java` replaces `TextFilePlugin.java` and gets the file in pieces. **Unverified:** not run on a device.
- Decision: save the files in the app instead of hiding the buttons. The page loads a server file before Android asks for the place, so a failed load leaves no empty file behind.
- The server setup connects to the new server only once `config.json` is saved.
