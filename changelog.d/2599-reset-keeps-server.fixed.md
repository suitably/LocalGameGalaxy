en: **Melodiq:** "Reset to defaults" no longer switches off the companion server for the whole app.
de: **Melodiq:** „Auf Standard zurücksetzen“ schaltet den Companion-Server nicht mehr für die ganze App aus.

- **Melodiq: "Reset to defaults" leaves the companion server alone** (#2599): the server's address and on/off switch are no longer Melodiq settings with a default of their own ("off"); only `companionSettings.ts` reads and writes them. A Workshop import in Tabletop no longer reports an unreachable server when only the default address is stored.
