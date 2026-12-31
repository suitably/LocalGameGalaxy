en: **Melodiq song search:** "Beyonce" now finds "Beyoncé", "Motorhead" finds "Motörhead".
de: **Melodiq-Songsuche:** „Beyonce“ findet jetzt „Beyoncé“, „Motorhead“ findet „Motörhead“.

- **Song search ignores accents** (#2437): Melodiq's library, the search from a phone, the list when copying songs from another server and `GET /api/songs?search=` find a song with or without its accents, also when the name is stored with separate accent characters (NFD). They use the comparison of Melodiq Notes, now `queryMatcher` in `src/lib/utils/searchText.ts`; words may come in any order.
