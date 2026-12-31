/** Songs with accents (#2437) or letters like ß and ø (#2483), for the tests of every search. */
export const ACCENT_SONGS = [
  { id: 'halo', title: 'Halo', artist: 'Beyoncé' },
  { id: 'ace', title: 'Ace of Spades', artist: 'Motörhead' },
  // Separate accent characters, as in files from a Mac.
  { id: 'men', title: 'Männer'.normalize('NFD'), artist: 'Herbert Grönemeyer'.normalize('NFD') },
  // Letters Unicode does not split into a base letter and an accent.
  { id: 'eple', title: 'Eple', artist: 'Røyksopp' },
  { id: 'strasse', title: 'Auf der Straße', artist: 'Die Toten' },
  { id: 'aenema', title: 'Ænema', artist: 'Tool' },
  { id: 'coeur', title: 'Comme des enfants', artist: 'Cœur de pirate' },
  { id: 'lzy', title: 'Łzy', artist: 'Đorđe' },
];

/** What is typed, and the id of the one song it finds. */
export const ACCENT_QUERIES: [query: string, id: string][] = [
  ['Beyoncé', 'halo'],
  ['Beyonce', 'halo'],
  ['Motorhead', 'ace'],
  ['Männer', 'men'],
  ['Royksopp', 'eple'],
  ['RØYKSOPP', 'eple'],
  ['Strasse', 'strasse'],
  ['STRAẞE', 'strasse'],
  ['Aenema', 'aenema'],
  ['Coeur', 'coeur'],
  ['Lzy', 'lzy'],
  ['Dorde', 'lzy'],
];
