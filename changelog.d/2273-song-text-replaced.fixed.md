en: **Melodiq:** a full disk or a stopped server no longer costs a song its lyrics while they are being saved.
de: **Melodiq:** Volle Platte oder Serverstopp beim Speichern kostet einen Song nicht mehr seinen Text.

- **Companion server: a song's `.txt` is replaced in one step** (#2273): lyrics edits, downloads, separations and AI syncs emptied the file and wrote it again, so a full disk or a stop in that moment cut off lyrics and notes, and a scan or a ZIP download could read half a file. The new text is now written next to the old one and takes its place once it is complete. The file's mode, its group and a symbolic link stay. Only where the file cannot be replaced (folder not writable, file mounted alone, group that cannot be kept) is it still written in place.
