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
  /** Set on a song the user added: its card. */
  added?: SongCard;
}

/** A corrected song; `id` names the song as the list has it. */
export interface Correction {
  id: string;
  song: Pick<Song, 'title' | 'artist' | 'year' | 'youtubeId'>;
  /** What the list said when the user corrected it. */
  listed: Correction['song'];
  /** The pull request it was submitted with. */
  sent?: string;
}

/** A playlist; the imported ones are the decks of song cards. */
export interface Deck {
  /** Deck code of the cards ("aaaa0007"), or the region of a deck without one ("de"). */
  id: string;
  name?: string;
  /** Card number (five digits) to song. */
  cards: Record<string, Song>;
  /** There is no list for it on this device, only cards the user added. */
  isOwn?: boolean;
  /** Like `DeckOffer.region`; only on a deck the user created. */
  region?: string;
  /** Cards the list names without a usable video; `youtubeId` is empty. They cannot be played. */
  incomplete?: Record<string, Song>;
  /** Cards of the list the user took out on this device. */
  removed?: Record<string, Song>;
}

export interface TextFile {
  name: string;
  text: string;
}

/** The CSV file of a deck. */
export interface DeckFile extends TextFile {
  /**
   * The collection's own list, so that everything else is a change of the user. A file the user
   * chose may hold changes too, until it was compared with the collection.
   */
  isList?: boolean;
}

/** A deck on its way into the library, with the CSV file it was read from. */
export interface LoadedDeck extends Deck {
  file?: DeckFile;
}

/** A deck the user started on purpose; it is there also without a card. */
export type CreatedDeck = Required<Pick<Deck, 'id' | 'name' | 'region'>>;

/** A card of a list the user took out; `id` names its song as the list has it. */
export interface Removal {
  deck: string;
  number: string;
  id: string;
  /** The pull request it was submitted with. */
  sent?: string;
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
  /** Five digits. */
  number: string;
  /** Like `DeckOffer.region`; absent on short codes, which do not name one. */
  region?: string;
}

/** A card the lists do not have, entered by the user. */
export interface AddedCard extends SongCard {
  /** Name of the deck when the card was added. */
  deckName: string;
  song: Correction['song'];
  /** The pull request it was submitted with. */
  sent?: string;
}

/** The added cards of one deck. */
export interface DeckAdditions {
  deck: string;
  name: string;
  region?: string;
  /** This device has no list of the deck, so the collection may not have it either. */
  isNew: boolean;
  cards: AddedCard[];
}

/** A removal with the song of the card, for people to read. */
export interface RemovedCard extends Removal {
  song: Song;
}

/** Everything the user changed in one deck and the collection can take. */
export interface DeckChanges extends DeckAdditions {
  corrections: Correction[];
  removals: RemovedCard[];
}

/** Changes of the user as this device keeps them. */
export interface OwnChanges {
  corrections: Correction[];
  added: AddedCard[];
  removals: Removal[];
}

export type CardLookup =
  | { type: 'song'; song: Song }
  | { type: 'no_card' }
  | { type: 'unknown_deck'; card: SongCard }
  | { type: 'unknown_song'; card: SongCard };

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

/** A song that can stand on a timeline. */
export type DatedSong = Song & { year: string };

/** Who shares one timeline: a player, or a team with its `members`. */
export interface TimelineSide {
  id: string;
  name: string;
  members?: readonly string[];
  /** Handicap: a gap next to a song of the same decade is right too. */
  decadeIsEnough?: boolean;
}

export interface TimelinePlayer extends TimelineSide {
  /** In year order. */
  songs: readonly DatedSong[];
}

/** The chips of a game with timelines; the players agree aloud on what they are worth. */
export interface ChipTable {
  /** Chips by player id. */
  held: Readonly<Record<string, number>>;
  /** Songs of earlier turns that nobody placed right, the newest first. */
  discarded: readonly DatedSong[];
}

/** A chip another player put on a gap of the timeline of the player on turn. */
interface Veto {
  playerId: string;
  /** Number of songs left of the gap. */
  gap: number;
}

/** What the setup decides: everybody for themselves up to a target, or all on one timeline. */
export type TimelineRules =
  | {
      mode: 'versus';
      /** Songs on the timeline that end the game, the first one included. */
      target: number;
      /** Chips everybody starts with; null for a game without chips. */
      startChips: number | null;
    }
  | { mode: 'together' };

interface VersusTable {
  mode: 'versus';
  target: number;
  /** In turn order. */
  players: TimelinePlayer[];
  /** Null when the game is played without chips. */
  chips: ChipTable | null;
}

interface TogetherTable {
  mode: 'together';
  /** In turn order. */
  players: TimelineSide[];
  /** The timeline of all, in year order. */
  songs: readonly DatedSong[];
  /** Wrong gaps left; the game ends with the last one. */
  lives: number;
}

interface TableProgress {
  /** Counts from 1; everybody has one turn per round. */
  round: number;
  /** YouTube ids of the songs drawn so far, for all players together. */
  played: readonly string[];
}

export type TimelineTable = (VersusTable | TogetherTable) & TableProgress;

export type PlacingTurn = TimelineTable & { phase: 'placing'; playerId: string; song: Song };
/** The gap is chosen and the others can object; only in a game with chips. */
export type VetoingTurn = VersusTable &
  TableProgress & {
    phase: 'vetoing';
    chips: ChipTable;
    playerId: string;
    song: Song;
    gap: number;
    /** In the order they were called. */
    vetoes: readonly Veto[];
  };
/** Number of songs left of the chosen gap; `late` when the time ran out before a choice. */
type GapChoice = number | 'late';

export type RevealedTurn = TimelineTable & {
  phase: 'revealed';
  playerId: string;
  song: Song;
  /** Null when the solution was asked for before a choice. */
  gap: GapChoice | null;
  vetoes: readonly Veto[];
  /** YouTube ids of the discarded songs the player on turn took since the solution. */
  taken: readonly string[];
};
export type TimelineTurn = PlacingTurn | VetoingTurn | RevealedTurn;
export type FinishedTimeline = TimelineTable & { phase: 'finished' };

/** The game with timelines on one device, each for themselves or together. */
export type TimelineGame = TimelineTurn | FinishedTimeline;
/** The same part of the game, but only against each other: chips are only there. */
export type Versus<T extends TimelineGame> = Extract<T, { mode: 'versus' }>;
