en: **Melodiq Notes:** Two re-scans at the same time no longer copy pieces of the old library twice.
de: **Melodiq Notes:** Gleichzeitiges Neu-Einlesen kopiert Stücke der alten Bibliothek nicht mehr doppelt.

- **Notes library: re-scans at the same time move each old piece once** (#2302): both runs read the marker file without the new pieces, so each made its own song folder, and some pieces were reported as failed. The startup migration, manual runs, re-scans and the confirmation now run one after the other per `NOTES_DIR` (`services/notesMigration.ts`).
