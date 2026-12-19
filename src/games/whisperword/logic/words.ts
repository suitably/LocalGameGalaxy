/**
 * Word lists of Whisperword (Flüsterwort) by language and difficulty [ID: GAME-WHISPERWORD-WORDS]
 */
import type { Difficulty } from './types';

type Lang = 'de' | 'en';

const list = (words: string): string[] => words.split(', ');

export const WORDS: Record<Lang, Record<Difficulty, string[]>> = {
  en: {
    easy: list(
      'apple, bicycle, bridge, candle, carrot, castle, cheese, clock, cloud, cow, door, dragon, drum, egg, elephant, fork, garden, guitar, hammer, hat, island, kite, ladder, lamp, lemon, moon, mountain, pencil, piano, pillow, pirate, rabbit, rainbow, river, rocket, sandwich, snowman, spoon, train, umbrella',
    ),
    medium: list(
      'anchor, backpack, bakery, balcony, campfire, compass, desert, dentist, diamond, elevator, fireworks, glacier, harbor, hedgehog, honey, igloo, lighthouse, magnet, marathon, mirror, museum, orchestra, parachute, passport, postcard, puzzle, recipe, satellite, scarecrow, shadow, skeleton, souvenir, submarine, telescope, thunder, tornado, treasure, tunnel, volcano, windmill',
    ),
    hard: list(
      'alibi, appetite, auction, avalanche, boredom, camouflage, coincidence, compromise, curiosity, deadline, echo, eclipse, election, gravity, homesickness, horizon, inheritance, insomnia, jealousy, labyrinth, lullaby, mirage, nostalgia, patience, prophecy, quarantine, rumor, sabotage, silence, superstition, sympathy, tradition, twilight, vacuum, vertigo, weekend, wisdom, witness, yawn, zodiac',
    ),
  },
  de: {
    easy: list(
      'Apfel, Fahrrad, Brücke, Kerze, Karotte, Burg, Käse, Uhr, Wolke, Kuh, Tür, Drache, Trommel, Ei, Elefant, Gabel, Garten, Gitarre, Hammer, Hut, Insel, Leiter, Lampe, Zitrone, Mond, Berg, Bleistift, Klavier, Kissen, Pirat, Hase, Regenbogen, Fluss, Rakete, Schneemann, Löffel, Zug, Regenschirm, Brot, Schlüssel',
    ),
    medium: list(
      'Anker, Rucksack, Bäckerei, Balkon, Lagerfeuer, Kompass, Wüste, Zahnarzt, Diamant, Aufzug, Feuerwerk, Gletscher, Hafen, Igel, Honig, Iglu, Leuchtturm, Magnet, Marathon, Spiegel, Museum, Orchester, Fallschirm, Reisepass, Postkarte, Puzzle, Rezept, Satellit, Vogelscheuche, Schatten, Skelett, Andenken, U-Boot, Fernrohr, Donner, Wirbelsturm, Schatz, Tunnel, Vulkan, Windmühle',
    ),
    hard: list(
      'Alibi, Appetit, Versteigerung, Lawine, Langeweile, Tarnung, Zufall, Kompromiss, Neugier, Frist, Echo, Sonnenfinsternis, Wahl, Schwerkraft, Heimweh, Horizont, Erbe, Schlaflosigkeit, Eifersucht, Labyrinth, Schlaflied, Fata Morgana, Sehnsucht, Geduld, Prophezeiung, Quarantäne, Gerücht, Sabotage, Stille, Aberglaube, Mitgefühl, Brauch, Dämmerung, Vakuum, Schwindel, Wochenende, Weisheit, Zeuge, Gähnen, Sternzeichen',
    ),
  },
};

export function wordsFor(language: string, difficulty: Difficulty): string[] {
  return WORDS[language.startsWith('de') ? 'de' : 'en'][difficulty];
}
