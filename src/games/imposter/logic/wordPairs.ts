/* eslint-disable max-lines -- data table, one record per word pair */
import type { WordPair } from './wordPairCategories';

/**
 * The bundled word pairs: one record per pair with both languages, so words and categories
 * cannot drift apart between English and German.
 */
export const WORD_PAIRS: WordPair[] = [
  // Food & Drinks
  { words: { en: ['Pizza', 'Burger'], de: ['Pizza', 'Burger'] }, categoryIds: ['food_drinks'] },
  { words: { en: ['Coffee', 'Tea'], de: ['Kaffee', 'Tee'] }, categoryIds: ['food_drinks'] },
  { words: { en: ['sushi', 'pizza'], de: ['Sushi', 'Pizza'] }, categoryIds: ['food_drinks'] },
  {
    words: { en: ['hamburger', 'hotdog'], de: ['Hamburger', 'Hotdog'] },
    categoryIds: ['food_drinks'],
  },
  {
    words: { en: ['chocolate', 'vanilla'], de: ['Schokolade', 'Vanille'] },
    categoryIds: ['food_drinks'],
  },
  { words: { en: ['beer', 'wine'], de: ['Bier', 'Wein'] }, categoryIds: ['food_drinks'] },
  { words: { en: ['whiskey', 'vodka'], de: ['Whiskey', 'Wodka'] }, categoryIds: ['food_drinks'] },
  { words: { en: ['milk', 'juice'], de: ['Milch', 'Saft'] }, categoryIds: ['food_drinks'] },
  { words: { en: ['bread', 'butter'], de: ['Brot', 'Butter'] }, categoryIds: ['food_drinks'] },
  { words: { en: ['rice', 'pasta'], de: ['Reis', 'Nudeln'] }, categoryIds: ['food_drinks'] },
  {
    words: { en: ['chicken', 'beef'], de: ['Hühnchen', 'Rindfleisch'] },
    categoryIds: ['food_drinks'],
  },
  { words: { en: ['salt', 'pepper'], de: ['Salz', 'Pfeffer'] }, categoryIds: ['food_drinks'] },
  { words: { en: ['sugar', 'honey'], de: ['Zucker', 'Honig'] }, categoryIds: ['food_drinks'] },
  { words: { en: ['water', 'soda'], de: ['Wasser', 'Limonade'] }, categoryIds: ['food_drinks'] },
  {
    words: { en: ['Pancake', 'Doughnut'], de: ['Pfannkuchen', 'Donut'] },
    categoryIds: ['food_drinks'],
  },
  {
    words: { en: ['Ice cream', 'Cake'], de: ['Eiscreme', 'Kuchen'] },
    categoryIds: ['food_drinks'],
  },
  { words: { en: ['Pizza', 'Pasta'], de: ['Pizza', 'Pasta'] }, categoryIds: ['food_drinks'] },
  { words: { en: ['Pizza', 'Lasagna'], de: ['Pizza', 'Lasagne'] }, categoryIds: ['food_drinks'] },
  { words: { en: ['Tortilla', 'Taco'], de: ['Tortilla', 'Taco'] }, categoryIds: ['food_drinks'] },
  {
    words: { en: ['Baguette', 'Ciabatta'], de: ['Baguette', 'Ciabatta'] },
    categoryIds: ['food_drinks'],
  },
  {
    words: { en: ['Hot Dog', 'Bratwurst'], de: ['Hot Dog', 'Bratwurst'] },
    categoryIds: ['food_drinks'],
  },
  {
    words: { en: ['Energy Drink', 'Soda'], de: ['Energy Drink', 'Limonade'] },
    categoryIds: ['food_drinks'],
  },
  {
    words: { en: ['Coconut milk', 'soy milk'], de: ['Kokosmilch', 'Sojamilch'] },
    categoryIds: ['food_drinks'],
  },
  { words: { en: ['Bread', 'Toast'], de: ['Brot', 'Toast'] }, categoryIds: ['food_drinks'] },

  // Nature & Animals
  { words: { en: ['Dog', 'Cat'], de: ['Hund', 'Katze'] }, categoryIds: ['nature_animals'] },
  {
    words: { en: ['Beach', 'Mountain'], de: ['Strand', 'Berg'] },
    categoryIds: ['nature_animals', 'places'],
  },
  { words: { en: ['Sun', 'Moon'], de: ['Sonne', 'Mond'] }, categoryIds: ['nature_animals'] },
  {
    words: { en: ['Banana', 'Apple'], de: ['Banane', 'Apfel'] },
    categoryIds: ['food_drinks', 'nature_animals'],
  },
  {
    words: { en: ['apple', 'orange'], de: ['Apfel', 'Orange'] },
    categoryIds: ['food_drinks', 'nature_animals'],
  },
  {
    words: { en: ['banana', 'strawberry'], de: ['Banane', 'Erdbeere'] },
    categoryIds: ['food_drinks', 'nature_animals'],
  },
  {
    words: { en: ['carrot', 'broccoli'], de: ['Karotte', 'Brokkoli'] },
    categoryIds: ['food_drinks', 'nature_animals'],
  },
  {
    words: { en: ['potato', 'tomato'], de: ['Kartoffel', 'Tomate'] },
    categoryIds: ['food_drinks', 'nature_animals'],
  },
  {
    words: { en: ['onion', 'garlic'], de: ['Zwiebel', 'Knoblauch'] },
    categoryIds: ['food_drinks', 'nature_animals'],
  },
  { words: { en: ['Dog', 'Wolf'], de: ['Hund', 'Wolf'] }, categoryIds: ['nature_animals'] },
  {
    words: { en: ['Apple', 'Pear'], de: ['Apfel', 'Birne'] },
    categoryIds: ['food_drinks', 'nature_animals'],
  },
  { words: { en: ['Mouse', 'Rat'], de: ['Maus', 'Ratte'] }, categoryIds: ['nature_animals'] },
  {
    words: { en: ['Cucumber', 'Zucchini'], de: ['Gurke', 'Zucchini'] },
    categoryIds: ['food_drinks', 'nature_animals'],
  },
  {
    words: { en: ['Strawberry', 'Raspberry'], de: ['Erdbeere', 'Himbeere'] },
    categoryIds: ['food_drinks', 'nature_animals'],
  },
  {
    words: { en: ['Banana', 'Plantain'], de: ['Banane', 'Kochbanane'] },
    categoryIds: ['food_drinks', 'nature_animals'],
  },
  {
    words: { en: ['Coconut', 'Pineapple'], de: ['Kokosnuss', 'Ananas'] },
    categoryIds: ['food_drinks', 'nature_animals'],
  },
  {
    words: { en: ['Dragon', 'Dinosaur'], de: ['Drache', 'Dinosaurier'] },
    categoryIds: ['nature_animals', 'entertainment'],
  },
  {
    words: { en: ['Volcano', 'Mountain'], de: ['Vulkan', 'Berg'] },
    categoryIds: ['nature_animals', 'places'],
  },
  {
    words: { en: ['Desert', 'Sand'], de: ['Wüste', 'Sand'] },
    categoryIds: ['nature_animals', 'places'],
  },
  { words: { en: ['Cloud', 'Fog'], de: ['Wolke', 'Nebel'] }, categoryIds: ['nature_animals'] },
  { words: { en: ['Snow', 'Hail'], de: ['Schnee', 'Hagel'] }, categoryIds: ['nature_animals'] },
  {
    words: { en: ['Jungle', 'Forest'], de: ['Dschungel', 'Wald'] },
    categoryIds: ['nature_animals', 'places'],
  },
  { words: { en: ['Parrot', 'Crow'], de: ['Papagei', 'Krähe'] }, categoryIds: ['nature_animals'] },
  { words: { en: ['Bat', 'Owl'], de: ['Fledermaus', 'Eule'] }, categoryIds: ['nature_animals'] },
  { words: { en: ['Wolf', 'Fox'], de: ['Wolf', 'Fuchs'] }, categoryIds: ['nature_animals'] },
  {
    words: { en: ['River', 'Lake'], de: ['Fluss', 'See'] },
    categoryIds: ['nature_animals', 'places'],
  },
  {
    words: { en: ['Ocean', 'River'], de: ['Ozean', 'Fluss'] },
    categoryIds: ['nature_animals', 'places'],
  },
  { words: { en: ['Tiger', 'Cheetah'], de: ['Tiger', 'Gepard'] }, categoryIds: ['nature_animals'] },
  { words: { en: ['Shark', 'Dolphin'], de: ['Hai', 'Delfin'] }, categoryIds: ['nature_animals'] },
  {
    words: { en: ['Penguin', 'Seagull'], de: ['Pinguin', 'Möwe'] },
    categoryIds: ['nature_animals'],
  },
  { words: { en: ['Moon', 'Planet'], de: ['Mond', 'Planet'] }, categoryIds: ['nature_animals'] },
  {
    words: { en: ['Comet', 'Asteroid'], de: ['Komet', 'Asteroid'] },
    categoryIds: ['nature_animals'],
  },
  {
    words: { en: ['Lake', 'Pond'], de: ['See', 'Teich'] },
    categoryIds: ['nature_animals', 'places'],
  },
  {
    words: { en: ['Giraffe', 'Zebra'], de: ['Giraffe', 'Zebra'] },
    categoryIds: ['nature_animals'],
  },
  {
    words: { en: ['Elephant', 'Rhino'], de: ['Elefant', 'Nashorn'] },
    categoryIds: ['nature_animals'],
  },
  {
    words: { en: ['Scorpion', 'Spider'], de: ['Skorpion', 'Spinne'] },
    categoryIds: ['nature_animals'],
  },
  {
    words: { en: ['Squid', 'Octopus'], de: ['Tintenfisch', 'Oktopus'] },
    categoryIds: ['nature_animals'],
  },
  {
    words: { en: ['Alligator', 'Crocodile'], de: ['Alligator', 'Krokodil'] },
    categoryIds: ['nature_animals'],
  },
  { words: { en: ['Oyster', 'Clam'], de: ['Auster', 'Muschel'] }, categoryIds: ['nature_animals'] },
  {
    words: { en: ['Jellyfish', 'Octopus'], de: ['Qualle', 'Tintenfisch'] },
    categoryIds: ['nature_animals'],
  },
  { words: { en: ['Birch', 'Shrub'], de: ['Birke', 'Strauch'] }, categoryIds: ['nature_animals'] },
  {
    words: { en: ['Fountain', 'Waterfall'], de: ['Brunnen', 'Wasserfall'] },
    categoryIds: ['nature_animals', 'places'],
  },
  { words: { en: ['Hawk', 'Vulture'], de: ['Habicht', 'Geier'] }, categoryIds: ['nature_animals'] },
  {
    words: { en: ['Lizard', 'Gecko'], de: ['Eidechse', 'Gecko'] },
    categoryIds: ['nature_animals'],
  },

  // Technology
  {
    words: { en: ['Apple', 'Microsoft'], de: ['Apple', 'Microsoft'] },
    categoryIds: ['technology', 'brands'],
  },
  {
    words: { en: ['Google', 'Facebook'], de: ['Google', 'Facebook'] },
    categoryIds: ['technology', 'brands'],
  },
  {
    words: { en: ['Amazon', 'Netflix'], de: ['Amazon', 'Netflix'] },
    categoryIds: ['technology', 'brands', 'entertainment'],
  },
  { words: { en: ['Laptop', 'Tablet'], de: ['Laptop', 'Tablet'] }, categoryIds: ['technology'] },
  {
    words: { en: ['Bitcoin', 'Ethereum'], de: ['Bitcoin', 'Ethereum'] },
    categoryIds: ['technology'],
  },
  {
    words: { en: ['Facebook', 'Instagram'], de: ['Facebook', 'Instagram'] },
    categoryIds: ['technology', 'brands'],
  },
  {
    words: { en: ['iPhone', 'Samsung'], de: ['iPhone', 'Samsung'] },
    categoryIds: ['technology', 'brands'],
  },
  {
    words: { en: ['PlayStation', 'Xbox'], de: ['PlayStation', 'Xbox'] },
    categoryIds: ['technology', 'games'],
  },
  { words: { en: ['Windows', 'MacOS'], de: ['Windows', 'MacOS'] }, categoryIds: ['technology'] },
  {
    words: { en: ['YouTube', 'TikTok'], de: ['YouTube', 'TikTok'] },
    categoryIds: ['technology', 'entertainment'],
  },
  {
    words: { en: ['Twitch', 'Kick'], de: ['Twitch', 'Kick'] },
    categoryIds: ['technology', 'entertainment'],
  },
  {
    words: { en: ['Spotify', 'Apple Music'], de: ['Spotify', 'Apple Music'] },
    categoryIds: ['technology', 'entertainment'],
  },
  { words: { en: ['Reddit', 'Discord'], de: ['Reddit', 'Discord'] }, categoryIds: ['technology'] },
  {
    words: { en: ['Instagram', 'Snapchat'], de: ['Instagram', 'Snapchat'] },
    categoryIds: ['technology', 'brands'],
  },
  { words: { en: ['ChatGPT', 'Gemini'], de: ['ChatGPT', 'Gemini'] }, categoryIds: ['technology'] },
  { words: { en: ['Laptop', 'Desktop'], de: ['Laptop', 'Desktop'] }, categoryIds: ['technology'] },
  {
    words: { en: ['Tablet', 'Smartphone'], de: ['Tablet', 'Smartphone'] },
    categoryIds: ['technology'],
  },
  { words: { en: ['Mouse', 'Keyboard'], de: ['Maus', 'Tastatur'] }, categoryIds: ['technology'] },
  { words: { en: ['TV', 'Laptop'], de: ['Fernseher', 'Laptop'] }, categoryIds: ['technology'] },
  {
    words: { en: ['Microphone', 'Camera'], de: ['Mikrofon', 'Kamera'] },
    categoryIds: ['technology'],
  },
  {
    words: { en: ['Twitch', 'Netflix'], de: ['Twitch', 'Netflix'] },
    categoryIds: ['technology', 'entertainment'],
  },
  {
    words: { en: ['Twitter', 'Facebook'], de: ['Twitter', 'Facebook'] },
    categoryIds: ['technology', 'brands'],
  },
  {
    words: { en: ['SpaceX', 'Tesla'], de: ['SpaceX', 'Tesla'] },
    categoryIds: ['technology', 'brands'],
  },

  // Brands & Companies
  {
    words: { en: ['Perfume', 'Deodorant'], de: ['Parfüm', 'Deo'] },
    categoryIds: ['brands', 'general'],
  },
  { words: { en: ['Adidas', 'Nike'], de: ['Adidas', 'Nike'] }, categoryIds: ['brands', 'sports'] },
  {
    words: { en: ['McDonalds', 'KFC'], de: ['McDonalds', 'KFC'] },
    categoryIds: ['brands', 'food_drinks'],
  },
  {
    words: { en: ['Burger King', "McDonald's"], de: ['Burger King', "McDonald's"] },
    categoryIds: ['brands', 'food_drinks'],
  },
  {
    words: { en: ['Sony', 'Samsung'], de: ['Sony', 'Samsung'] },
    categoryIds: ['brands', 'technology'],
  },
  { words: { en: ['Mercedes', 'BMW'], de: ['Mercedes', 'BMW'] }, categoryIds: ['brands'] },
  { words: { en: ['Tesla', 'Porsche'], de: ['Tesla', 'Porsche'] }, categoryIds: ['brands'] },
  {
    words: { en: ['Ferrari', 'Lamborghini'], de: ['Ferrari', 'Lamborghini'] },
    categoryIds: ['brands'],
  },
  {
    words: { en: ['Coca-Cola', 'Pepsi'], de: ['Coca-Cola', 'Pepsi'] },
    categoryIds: ['brands', 'food_drinks'],
  },

  // Sports
  {
    words: { en: ['Football', 'Basketball'], de: ['Fußball', 'Basketball'] },
    categoryIds: ['sports'],
  },
  { words: { en: ['Soccer', 'Rugby'], de: ['Fußball', 'Rugby'] }, categoryIds: ['sports'] },
  { words: { en: ['Tennis', 'Badminton'], de: ['Tennis', 'Badminton'] }, categoryIds: ['sports'] },
  {
    words: { en: ['Skiing', 'Snow'], de: ['Skifahren', 'Schnee'] },
    categoryIds: ['sports', 'nature_animals'],
  },
  { words: { en: ['Swimming', 'Diving'], de: ['Schwimmen', 'Tauchen'] }, categoryIds: ['sports'] },
  { words: { en: ['Running', 'Jogging'], de: ['Laufen', 'Joggen'] }, categoryIds: ['sports'] },
  {
    words: { en: ['Bicycle', 'Motorcycle'], de: ['Fahrrad', 'Motorrad'] },
    categoryIds: ['sports', 'general'],
  },
  { words: { en: ['Boxing', 'Karate'], de: ['Boxen', 'Karate'] }, categoryIds: ['sports'] },
  { words: { en: ['Hockey', 'Soccer'], de: ['Hockey', 'Fußball'] }, categoryIds: ['sports'] },
  { words: { en: ['Bowling', 'Golf'], de: ['Bowling', 'Golf'] }, categoryIds: ['sports'] },
  { words: { en: ['Marathon', 'Sprint'], de: ['Marathon', 'Sprint'] }, categoryIds: ['sports'] },
  {
    words: { en: ['Fencing', 'Archery'], de: ['Fechten', 'Bogenschießen'] },
    categoryIds: ['sports'],
  },
  {
    words: { en: ['Volleyball', 'Basketball'], de: ['Volleyball', 'Basketball'] },
    categoryIds: ['sports'],
  },
  {
    words: { en: ['Table tennis', 'Badminton'], de: ['Tischtennis', 'Badminton'] },
    categoryIds: ['sports'],
  },
  {
    words: { en: ['Baseball', 'Football'], de: ['Baseball', 'Football'] },
    categoryIds: ['sports'],
  },
  {
    words: { en: ['Surfboard', 'Skateboard'], de: ['Surfbrett', 'Skateboard'] },
    categoryIds: ['sports'],
  },
  { words: { en: ['Golf', 'Cricket'], de: ['Golf', 'Cricket'] }, categoryIds: ['sports'] },
  { words: { en: ['UFC', 'WWE'], de: ['UFC', 'WWE'] }, categoryIds: ['sports', 'entertainment'] },
  { words: { en: ['Olympics', 'World Cup'], de: ['Olympia', 'WM'] }, categoryIds: ['sports'] },
  { words: { en: ['NBA', 'NFL'], de: ['NBA', 'NFL'] }, categoryIds: ['sports'] },
  {
    words: { en: ['Bayern Munich', 'Real Madrid'], de: ['Bayern München', 'Real Madrid'] },
    categoryIds: ['sports'],
  },

  // Entertainment
  {
    words: { en: ['Lord of the rings', 'Hobbit'], de: ['Herr der Ringe', 'Der Hobbit'] },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['Harry Potter', 'Lord Voldemort'], de: ['Harry Potter', 'Lord Voldemort'] },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['Superman', 'Batman'], de: ['Superman', 'Batman'] },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['Spiderman', 'Ironman'], de: ['Spiderman', 'Ironman'] },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['Captain America', 'Thor'], de: ['Captain America', 'Thor'] },
    categoryIds: ['entertainment'],
  },
  { words: { en: ['Music', 'Dancing'], de: ['Musik', 'Tanzen'] }, categoryIds: ['entertainment'] },
  { words: { en: ['Ghost', 'Zombie'], de: ['Geist', 'Zombie'] }, categoryIds: ['entertainment'] },
  {
    words: { en: ['Ballet', 'Hip Hop'], de: ['Ballett', 'Hip Hop'] },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['Radio', 'Podcast'], de: ['Radio', 'Podcast'] },
    categoryIds: ['entertainment', 'technology'],
  },
  {
    words: { en: ['online news', 'Newspaper'], de: ['Online Nachrichten', 'Zeitung'] },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['Concert', 'Festival'], de: ['Konzert', 'Festival'] },
    categoryIds: ['entertainment'],
  },
  { words: { en: ['Netflix', 'Cinema'], de: ['Netflix', 'Kino'] }, categoryIds: ['entertainment'] },
  {
    words: {
      en: ['Game of Thrones', 'Lord of the Rings'],
      de: ['Game of Thrones', 'Herr der Ringe'],
    },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['Star Wars', 'Star Trek'], de: ['Star Wars', 'Star Trek'] },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['Harry Potter', 'Percy Jackson'], de: ['Harry Potter', 'Percy Jackson'] },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['Sherlock Holmes', 'Hercule Poirot'], de: ['Sherlock Holmes', 'Hercule Poirot'] },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['Dracula', 'Frankenstein'], de: ['Dracula', 'Frankenstein'] },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['James Bond', 'Secret Service'], de: ['James Bond', 'Geheimdienst'] },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['Homer Simpson', 'Peter Griffin'], de: ['Homer Simpson', 'Peter Griffin'] },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['SpongeBob', 'Patrick'], de: ['SpongeBob', 'Patrick'] },
    categoryIds: ['entertainment'],
  },
  {
    words: { en: ['Godzilla', 'King Kong'], de: ['Godzilla', 'King Kong'] },
    categoryIds: ['entertainment'],
  },
  { words: { en: ['Techno', 'Rap'], de: ['Techno', 'Rap'] }, categoryIds: ['entertainment'] },
  { words: { en: ['Rock', 'Pop'], de: ['Rock', 'Pop'] }, categoryIds: ['entertainment'] },
  { words: { en: ['Novel', 'Poem'], de: ['Roman', 'Gedicht'] }, categoryIds: ['entertainment'] },
  {
    words: { en: ['Dictionary', 'Encyclopedia'], de: ['Wörterbuch', 'Enzyklopädie'] },
    categoryIds: ['entertainment', 'general'],
  },
  { words: { en: ['Thor', 'Lightning'], de: ['Thor', 'Blitz'] }, categoryIds: ['entertainment'] },
  { words: { en: ['Obi Wan', 'Force'], de: ['Obi Wan', 'Macht'] }, categoryIds: ['entertainment'] },

  // Famous People
  {
    words: { en: ['Einstein', 'Newton'], de: ['Einstein', 'Newton'] },
    categoryIds: ['famous_people'],
  },
  {
    words: { en: ['Elvis', 'The Beatles'], de: ['Elvis', 'The Beatles'] },
    categoryIds: ['famous_people', 'entertainment'],
  },
  {
    words: { en: ['Leonardo da Vinci', 'Michelangelo'], de: ['Leonardo da Vinci', 'Michelangelo'] },
    categoryIds: ['famous_people'],
  },
  {
    words: { en: ['Napoleon', 'Caesar'], de: ['Napoleon', 'Cäsar'] },
    categoryIds: ['famous_people'],
  },
  { words: { en: ['Hitler', 'Stalin'], de: ['Hitler', 'Stalin'] }, categoryIds: ['famous_people'] },
  {
    words: { en: ['Picasso', 'Van Gogh'], de: ['Picasso', 'Van Gogh'] },
    categoryIds: ['famous_people'],
  },
  {
    words: { en: ['Mozart', 'Beethoven'], de: ['Mozart', 'Beethoven'] },
    categoryIds: ['famous_people', 'entertainment'],
  },
  {
    words: { en: ['Messi', 'Ronaldo'], de: ['Messi', 'Ronaldo'] },
    categoryIds: ['famous_people', 'sports'],
  },

  // Games
  {
    words: { en: ['Mario', 'Luigi'], de: ['Mario', 'Luigi'] },
    categoryIds: ['games', 'entertainment'],
  },
  {
    words: { en: ['Sonic', 'Tails'], de: ['Sonic', 'Tails'] },
    categoryIds: ['games', 'entertainment'],
  },
  { words: { en: ['Pac-Man', 'Tetris'], de: ['Pac-Man', 'Tetris'] }, categoryIds: ['games'] },
  {
    words: { en: ['Fortnite', 'Minecraft'], de: ['Fortnite', 'Minecraft'] },
    categoryIds: ['games'],
  },
  {
    words: { en: ['Call of Duty', 'Battlefield'], de: ['Call of Duty', 'Battlefield'] },
    categoryIds: ['games'],
  },
  { words: { en: ['Lego', 'Playmobil'], de: ['Lego', 'Playmobil'] }, categoryIds: ['games'] },
  { words: { en: ['UNO', 'Monopoly'], de: ['UNO', 'Monopoly'] }, categoryIds: ['games'] },
  { words: { en: ['Catan', 'Risk'], de: ['Catan', 'Risiko'] }, categoryIds: ['games'] },
  { words: { en: ['Blackjack', 'Poker'], de: ['Blackjack', 'Poker'] }, categoryIds: ['games'] },
  { words: { en: ['Bingo', 'Roulette'], de: ['Bingo', 'Roulette'] }, categoryIds: ['games'] },
  {
    words: { en: ['Puzzle', 'Crossword'], de: ['Puzzle', 'Kreuzworträtsel'] },
    categoryIds: ['games'],
  },
  { words: { en: ['Cards', 'Dice'], de: ['Kartenspiel', 'Würfel'] }, categoryIds: ['games'] },

  // Places
  {
    words: { en: ['New York', 'Los Angeles'], de: ['New York', 'Los Angeles'] },
    categoryIds: ['places'],
  },
  { words: { en: ['Paris', 'London'], de: ['Paris', 'London'] }, categoryIds: ['places'] },
  { words: { en: ['Rome', 'Athens'], de: ['Rom', 'Athen'] }, categoryIds: ['places'] },
  { words: { en: ['Sydney', 'Melbourne'], de: ['Sydney', 'Melbourne'] }, categoryIds: ['places'] },
  {
    words: { en: ['Rio de Janeiro', 'Buenos Aires'], de: ['Rio de Janeiro', 'Buenos Aires'] },
    categoryIds: ['places'],
  },
  {
    words: { en: ['Mount Everest', 'Nepal'], de: ['Mount Everest', 'Nepal'] },
    categoryIds: ['places'],
  },
  {
    words: { en: ['Amazon', 'Nile'], de: ['Amazonas', 'Nil'] },
    categoryIds: ['places', 'nature_animals'],
  },
  {
    words: { en: ['Grand Canyon', 'Niagara Falls'], de: ['Grand Canyon', 'Niagarafälle'] },
    categoryIds: ['places'],
  },
  {
    words: { en: ['Taj Mahal', 'Great Wall of China'], de: ['Taj Mahal', 'Chinesische Mauer'] },
    categoryIds: ['places'],
  },
  {
    words: { en: ['Eiffel Tower', 'Statue of Liberty'], de: ['Eiffelturm', 'Freiheitsstatue'] },
    categoryIds: ['places'],
  },
  {
    words: { en: ['Big Ben', 'Leaning Tower of Pisa'], de: ['Big Ben', 'Schiefer Turm von Pisa'] },
    categoryIds: ['places'],
  },
  { words: { en: ['Japan', 'China'], de: ['Japan', 'China'] }, categoryIds: ['places'] },
  {
    words: { en: ['Germany', 'Beer'], de: ['Deutschland', 'Bier'] },
    categoryIds: ['places', 'food_drinks'],
  },
  {
    words: { en: ['France', 'Eiffel Tower'], de: ['Frankreich', 'Eiffelturm'] },
    categoryIds: ['places'],
  },
  {
    words: { en: ['Germany', 'France'], de: ['Deutschland', 'Frankreich'] },
    categoryIds: ['places'],
  },
  { words: { en: ['London', 'Paris'], de: ['London', 'Paris'] }, categoryIds: ['places'] },
  {
    words: { en: ['Los Angeles', 'New York'], de: ['Los Angeles', 'New York'] },
    categoryIds: ['places'],
  },
  { words: { en: ['Harvard', 'MIT'], de: ['Harvard', 'MIT'] }, categoryIds: ['places'] },
  { words: { en: ['Oxford', 'Highschool'], de: ['Oxford', 'Schule'] }, categoryIds: ['places'] },
  { words: { en: ['Pyramid', 'Temple'], de: ['Pyramide', 'Tempel'] }, categoryIds: ['places'] },
  { words: { en: ['Castle', 'House'], de: ['Burg', 'Haus'] }, categoryIds: ['places', 'general'] },

  // General
  { words: { en: ['Car', 'Bus'], de: ['Auto', 'Bus'] }, categoryIds: ['general'] },
  { words: { en: ['backpack', 'suitcase'], de: ['Rucksack', 'Koffer'] }, categoryIds: ['general'] },
  { words: { en: ['jacuzzi', 'sauna'], de: ['Whirlpool', 'Sauna'] }, categoryIds: ['general'] },
  {
    words: { en: ['sneakers', 'sandals'], de: ['Turnschuhe', 'Sandalen'] },
    categoryIds: ['general'],
  },
  {
    words: { en: ['sunglasses', 'eyeglasses'], de: ['Sonnenbrille', 'Brille'] },
    categoryIds: ['general'],
  },
  {
    words: { en: ['piano', 'guitar'], de: ['Klavier', 'Gitarre'] },
    categoryIds: ['general', 'entertainment'],
  },
  { words: { en: ['cruise', 'safari'], de: ['Kreuzfahrt', 'Safari'] }, categoryIds: ['general'] },
  { words: { en: ['virus', 'bacteria'], de: ['Virus', 'Bakterien'] }, categoryIds: ['general'] },
  { words: { en: ['Car', 'Bike'], de: ['Auto', 'Fahrrad'] }, categoryIds: ['general'] },
  {
    words: { en: ['Pencil', 'Pen'], de: ['Bleistift', 'Kugelschreiber'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Doctor', 'Surgeon'], de: ['Arzt', 'Chirurg'] }, categoryIds: ['general'] },
  { words: { en: ['Bomb', 'Gun'], de: ['Bombe', 'Gewehr'] }, categoryIds: ['general'] },
  { words: { en: ['Shirt', 'Sweater'], de: ['Hemd', 'Pullover'] }, categoryIds: ['general'] },
  { words: { en: ['Watch', 'Ring'], de: ['Uhr', 'Ring'] }, categoryIds: ['general'] },
  {
    words: { en: ['Plane', 'Helicopter'], de: ['Flugzeug', 'Hubschrauber'] },
    categoryIds: ['general'],
  },
  {
    words: { en: ['Teacher', 'Professor'], de: ['Lehrer', 'Professor'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Knife', 'Scissors'], de: ['Messer', 'Schere'] }, categoryIds: ['general'] },
  { words: { en: ['Chair', 'Bench'], de: ['Stuhl', 'Bank'] }, categoryIds: ['general'] },
  { words: { en: ['Train', 'Bus'], de: ['Zug', 'Bus'] }, categoryIds: ['general'] },
  {
    words: { en: ['Mirror', 'window pane'], de: ['Spiegel', 'Fensterscheibe'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Shovel', 'Axe'], de: ['Schaufel', 'Axt'] }, categoryIds: ['general'] },
  {
    words: { en: ['Chef', 'Kitchen counter'], de: ['Küchenchef', 'Küchentheke'] },
    categoryIds: ['general', 'food_drinks'],
  },
  {
    words: { en: ['Detective', 'Criminal'], de: ['Detektiv', 'Verbrecher'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Clock', 'Watch'], de: ['Uhr', 'Armbanduhr'] }, categoryIds: ['general'] },
  {
    words: { en: ['Painting', 'Sketch'], de: ['Gemälde', 'Skizze'] },
    categoryIds: ['general', 'entertainment'],
  },
  {
    words: { en: ['Umbrella', 'Parasol'], de: ['Regenschirm', 'Sonnenschirm'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Suit', 'necktie'], de: ['Anzug', 'Krawatte'] }, categoryIds: ['general'] },
  {
    words: { en: ['Socks', 'Stockings'], de: ['Socken', 'Strumpfhosen'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Belt', 'Jeans'], de: ['Gürtel', 'Jeans'] }, categoryIds: ['general'] },
  { words: { en: ['Crown', 'Hat'], de: ['Krone', 'Hut'] }, categoryIds: ['general'] },
  { words: { en: ['Candle', 'Lantern'], de: ['Kerze', 'Laterne'] }, categoryIds: ['general'] },
  {
    words: { en: ['Library', 'University'], de: ['Bibliothek', 'Universität'] },
    categoryIds: ['general', 'places'],
  },
  {
    words: { en: ['Museum', 'Gallery'], de: ['Museum', 'Galerie'] },
    categoryIds: ['general', 'places'],
  },
  {
    words: { en: ['Pen', 'Paper'], de: ['Kugelschreiber', 'Blatt Papier'] },
    categoryIds: ['general'],
  },
  {
    words: { en: ['Moon', 'Sun'], de: ['Mond', 'Sonne'] },
    categoryIds: ['general', 'nature_animals'],
  },
  {
    words: { en: ['Elevator', 'Escalator'], de: ['Aufzug', 'Rolltreppe'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Ferry', 'Cruise'], de: ['Fähre', 'Kreuzfahrt'] }, categoryIds: ['general'] },
  { words: { en: ['Map', 'GPS'], de: ['Karte', 'GPS'] }, categoryIds: ['general', 'technology'] },
  { words: { en: ['Sailboat', 'Yacht'], de: ['Segelboot', 'Yacht'] }, categoryIds: ['general'] },
  {
    words: { en: ['Meteor', 'Satellite'], de: ['Meteor', 'Satellit'] },
    categoryIds: ['general', 'nature_animals'],
  },
  {
    words: { en: ['Planet', 'Star'], de: ['Planet', 'Stern'] },
    categoryIds: ['general', 'nature_animals'],
  },
  {
    words: { en: ['Earthquake', 'Tsunami'], de: ['Erdbeben', 'Tsunami'] },
    categoryIds: ['general', 'nature_animals'],
  },
  { words: { en: ['CIA', 'FBI'], de: ['CIA', 'FBI'] }, categoryIds: ['general'] },
  { words: { en: ['Car', 'Truck'], de: ['Auto', 'LKW'] }, categoryIds: ['general'] },
  {
    words: { en: ['Bridge', 'Tunnel'], de: ['Brücke', 'Tunnel'] },
    categoryIds: ['general', 'places'],
  },
  { words: { en: ['Bus', 'Tram'], de: ['Bus', 'Straßenbahn'] }, categoryIds: ['general'] },
  {
    words: { en: ['Train', 'Monorail'], de: ['Zug', 'Einschienenbahn'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Boat', 'Submarine'], de: ['Boot', 'U-Boot'] }, categoryIds: ['general'] },
  { words: { en: ['Notebook', 'Diary'], de: ['Notizbuch', 'Tagebuch'] }, categoryIds: ['general'] },
  { words: { en: ['Spoon', 'Fork'], de: ['Löffel', 'Gabel'] }, categoryIds: ['general'] },
  {
    words: { en: ['Bakery', 'Butcher'], de: ['Bäckerei', 'Metzgerei'] },
    categoryIds: ['general', 'food_drinks'],
  },
  { words: { en: ['Plate', 'Bowl'], de: ['Teller', 'Schüssel'] }, categoryIds: ['general'] },
  { words: { en: ['Gold', 'Silver'], de: ['Gold', 'Silber'] }, categoryIds: ['general'] },
  { words: { en: ['Platinum', 'Gold'], de: ['Platin', 'Gold'] }, categoryIds: ['general'] },
  { words: { en: ['Jacket', 'Coat'], de: ['Jacke', 'Mantel'] }, categoryIds: ['general'] },
  { words: { en: ['Scarf', 'Tie'], de: ['Schal', 'Krawatte'] }, categoryIds: ['general'] },
  { words: { en: ['Boots', 'Sneakers'], de: ['Stiefel', 'Turnschuhe'] }, categoryIds: ['general'] },
  { words: { en: ['Helmet', 'Hat'], de: ['Helm', 'Hut'] }, categoryIds: ['general'] },
  {
    words: { en: ['Necklace', 'Bracelet'], de: ['Halskette', 'Armband'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Ring', 'Earring'], de: ['Ring', 'Ohrring'] }, categoryIds: ['general'] },
  {
    words: { en: ['Microphone', 'Speaker'], de: ['Mikrofon', 'Lautsprecher'] },
    categoryIds: ['general', 'technology'],
  },
  {
    words: { en: ['Headphones', 'Earbuds'], de: ['Kopfhörer', 'Ohrstöpsel'] },
    categoryIds: ['general', 'technology'],
  },
  {
    words: { en: ['Television', 'Radio'], de: ['Fernseher', 'Radio'] },
    categoryIds: ['general', 'technology'],
  },
  {
    words: { en: ['Projector', 'Screen'], de: ['Projektor', 'Leinwand'] },
    categoryIds: ['general', 'technology'],
  },
  {
    words: { en: ['Calculator', 'Typewriter'], de: ['Taschenrechner', 'Schreibmaschine'] },
    categoryIds: ['general', 'technology'],
  },
  {
    words: { en: ['Flashlight', 'Lantern'], de: ['Taschenlampe', 'Laterne'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Tent', 'Cabin'], de: ['Zelt', 'Hütte'] }, categoryIds: ['general'] },
  { words: { en: ['Compass', 'Map'], de: ['Kompass', 'Karte'] }, categoryIds: ['general'] },
  {
    words: { en: ['Boarding pass', 'ID card'], de: ['Bordkarte', 'Ausweis'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Ticket', 'Invoice'], de: ['Ticket', 'Rechnung'] }, categoryIds: ['general'] },
  { words: { en: ['Passport', 'Ticket'], de: ['Reisepass', 'Ticket'] }, categoryIds: ['general'] },
  { words: { en: ['Subway', 'Taxi'], de: ['U-Bahn', 'Taxi'] }, categoryIds: ['general'] },
  { words: { en: ['Sky', 'Jet'], de: ['Himmel', 'Jet'] }, categoryIds: ['general'] },
  {
    words: { en: ['Motorcycle', 'Scooter'], de: ['Motorrad', 'Roller'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Pharmacist', 'Doctor'], de: ['Apotheker', 'Arzt'] }, categoryIds: ['general'] },
  {
    words: { en: ['Engineer', 'Architect'], de: ['Ingenieur', 'Architekt'] },
    categoryIds: ['general'],
  },
  {
    words: { en: ['Firefighter', 'Policeman'], de: ['Feuerwehrmann', 'Polizist'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Pilot', 'Astronaut'], de: ['Pilot', 'Astronaut'] }, categoryIds: ['general'] },
  { words: { en: ['Judge', 'Punishment'], de: ['Richter', 'Strafe'] }, categoryIds: ['general'] },
  {
    words: { en: ['Baker', 'Chef'], de: ['Bäcker', 'Koch'] },
    categoryIds: ['general', 'food_drinks'],
  },
  { words: { en: ['Farmer', 'Fisherman'], de: ['Bauer', 'Fischer'] }, categoryIds: ['general'] },
  {
    words: { en: ['Blacksmith', 'Carpenter'], de: ['Schmied', 'Zimmermann'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Heaven', 'Hell'], de: ['Himmel', 'Hölle'] }, categoryIds: ['general'] },
  {
    words: { en: ['Sky', 'Clouds'], de: ['Himmel', 'Wolken'] },
    categoryIds: ['general', 'nature_animals'],
  },
  {
    words: { en: ['Movie', 'Actor'], de: ['Film', 'Schauspieler'] },
    categoryIds: ['general', 'entertainment'],
  },
  {
    words: { en: ['Screen', 'TV'], de: ['Leinwand', 'Fernseher'] },
    categoryIds: ['general', 'technology'],
  },
  {
    words: { en: ['UFO', 'Drones'], de: ['UFO', 'Drohnen'] },
    categoryIds: ['general', 'technology'],
  },
  { words: { en: ['God', 'Heaven'], de: ['Gott', 'Himmel'] }, categoryIds: ['general'] },
  { words: { en: ['Wardrobe', 'Showcase'], de: ['Schrank', 'Vitrine'] }, categoryIds: ['general'] },
  { words: { en: ['Radiator', 'Hairdryer'], de: ['Heizung', 'Föhn'] }, categoryIds: ['general'] },
  { words: { en: ['Lamp', 'Candle'], de: ['Lampe', 'Kerze'] }, categoryIds: ['general'] },
  { words: { en: ['Pillow', 'Blanket'], de: ['Kissen', 'Decke'] }, categoryIds: ['general'] },
  {
    words: { en: ['Oven', 'Microwave'], de: ['Ofen', 'Mikrowelle'] },
    categoryIds: ['general', 'technology'],
  },
  { words: { en: ['Pan', 'Pot'], de: ['Pfanne', 'Topf'] }, categoryIds: ['general'] },
  { words: { en: ['Stairs', 'Elevator'], de: ['Treppe', 'Aufzug'] }, categoryIds: ['general'] },
  { words: { en: ['Window', 'Door'], de: ['Fenster', 'Tür'] }, categoryIds: ['general'] },
  { words: { en: ['Oven', 'Heating'], de: ['Ofen', 'Heizung'] }, categoryIds: ['general'] },
  {
    words: { en: ['Wristwatch', 'Alarm Clock'], de: ['Armbanduhr', 'Wecker'] },
    categoryIds: ['general'],
  },
  { words: { en: ['Bed', 'Sofa'], de: ['Bett', 'Sofa'] }, categoryIds: ['general'] },
  { words: { en: ['Book', 'Newspaper'], de: ['Buch', 'Zeitung'] }, categoryIds: ['general'] },
  {
    words: { en: ['Forest', 'Park'], de: ['Wald', 'Park'] },
    categoryIds: ['general', 'places', 'nature_animals'],
  },
  {
    words: { en: ['Cinema', 'Bowling'], de: ['Kino', 'Bowling'] },
    categoryIds: ['general', 'entertainment'],
  },
  {
    words: { en: ['Swimming Pool', 'Beach'], de: ['Schwimmbad', 'Strand'] },
    categoryIds: ['general', 'places'],
  },
  { words: { en: ['Glass', 'Cup'], de: ['Glas', 'Tasse'] }, categoryIds: ['general'] },
  { words: { en: ['Job', 'Hobby'], de: ['Job', 'Hobby'] }, categoryIds: ['general'] },
  {
    words: { en: ['Jesus', 'Santa Claus'], de: ['Jesus', 'Weihnachtsmann'] },
    categoryIds: ['general'],
  },
  { words: { en: ['bra', 'bikini'], de: ['BH', 'Bikini'] }, categoryIds: ['general'] },
  { words: { en: ['Denim', 'Corduroy'], de: ['Jeansstoff', 'Cord'] }, categoryIds: ['general'] },
];
