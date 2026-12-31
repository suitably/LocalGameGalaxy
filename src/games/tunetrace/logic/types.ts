export interface Song {
  title: string;
  artist: string;
  /** Four digits; absent when the list does not know it. */
  year?: string;
  /** What the artist is, as the list words it ("Band", "Solo-Künstler"). */
  artistType?: string;
  /** Also tells songs apart. */
  youtubeId: string;
  /** Set on a song the user corrected: what the list says. */
  original?: Song;
}

/** A corrected song; `id` names the song as the list has it. */
export interface Correction {
  id: string;
  song: Pick<Song, 'title' | 'artist' | 'year' | 'youtubeId'>;
  /** What the list said when the user corrected it. */
  listed: Correction['song'];
}

/** A playlist; the imported ones are the decks of song cards. */
export interface Deck {
  /** Deck code of the cards ("aaaa0007"), or the region of a deck without one ("de"). */
  id: string;
  name?: string;
  /** Card number (five digits) to song. */
  cards: Record<string, Song>;
}

/** A deck the online collection has. */
export interface DeckOffer {
  id: string;
  name: string;
  /** Country code in lower case, or "nordics". */
  region: string;
  file: string;
}

export interface SongCard {
  deck: string;
  number: string;
}

export type CardLookup =
  | { type: 'song'; song: Song }
  | { type: 'no_card' }
  | { type: 'unknown_deck'; deck: string }
  | { type: 'unknown_song'; number: string };

export type Round =
  | {
      source: 'playlist';
      deck: Deck;
      song: Song;
      /** YouTube ids of the songs heard so far, this one last. */
      played: readonly string[];
      revealed: boolean;
    }
  | { source: 'card'; song: Song; revealed: boolean };
