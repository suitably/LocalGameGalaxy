/** Songs with accents and the queries that must find them (#2437), for the tests of every search. */
export const ACCENT_SONGS = [
  { id: 'halo', title: 'Halo', artist: 'Beyoncé' },
  { id: 'ace', title: 'Ace of Spades', artist: 'Motörhead' },
  // Separate accent characters, as in files from a Mac.
  { id: 'men', title: 'Männer'.normalize('NFD'), artist: 'Herbert Grönemeyer'.normalize('NFD') },
];

/** What is typed, and the id of the one song it finds. */
export const ACCENT_QUERIES: [query: string, id: string][] = [
  ['Beyoncé', 'halo'],
  ['Beyonce', 'halo'],
  ['Motorhead', 'ace'],
  ['Männer', 'men'],
];
