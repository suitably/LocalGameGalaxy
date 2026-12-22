import i18next from 'i18next';

let cardsI18nInitialized = false;

export const initCardsI18n = () => {
  if (cardsI18nInitialized) return;
  const add = () => {
    cardsI18nInitialized = true;
    i18next.addResourceBundle(
      'de',
      'translation',
      {
        games: {
          cards: {
            title: 'Kartenspiele',
            help: {
              title: 'So funktioniert es',
              rules: [
                'Wähle ein Kartenspiel und trage die Mitspieler ein.',
                'Schwimmen: Jeder startet mit Leben; wer die Runde verliert, verliert ein Leben und scheidet bei null aus.',
                'Oh Hell / Wizard: Vor jeder Runde Stiche ansagen, danach die tatsächlichen Stiche eintragen; die Punkte werden berechnet.',
                'Mit dem universellen Zähler führst du Punkte für jedes andere Kartenspiel.',
              ],
            },
            description:
              'Digitale Punktezähler, Lebensverwaltung (Schwimmen) und Stichrechner (Oh Hell) für echte Kartenspiele.',
            select_game: 'Kartenspiel wählen',
            players_title: 'Mitspieler',
            add_player_placeholder: 'Neuer Spielername...',
            start_session: 'Spiel starten',
            round: 'Runde',
            cards_count: 'Karten',
            eliminated: 'Ertrunken',
            swimming_status: 'Schwimmt (0 Leben)',
            feuer: 'Feuer',
            feuer_tooltip: 'Feuer / 3 Asse (33 Punkte)',
            evaluate_round: 'Runde auswerten',
            has_won: 'hat gewonnen!',
            survived_all: 'Hat alle Runden überstanden!',
            play_again: 'Nochmal spielen',
            round_history: 'Rundenhistorie',
            current_score: 'Punktestand',
            reset_delta: 'Auf 0 zurücksetzen',
            undo: 'Rückgängig',
            restart: 'Neu starten',
            restart_title: 'Partie neu starten?',
            restart_message: 'Alle Runden und Punkte dieser Partie werden gelöscht.',
            decrease_points: 'Einen Punkt weniger für {{name}}',
            increase_points: 'Einen Punkt mehr für {{name}}',
            phase_bidding: 'Stichansage (Vorhersage)',
            phase_tricks: 'Ergebnis (Gemachte Stiche)',
            total_bids: 'Gesamtansage',
            bid_label: 'Ansage',
            tricks_label: 'Stiche',
            continue_to_tricks: 'Ansagen fixieren & Runde spielen',
            complete_round: 'Runde abschließen',
            game_finished: 'Spiel beendet',
            score_table: 'Punktetabelle',
            add_round_points: 'Rundenpunkte eintragen',
            schwimmen: {
              title: 'Schwimmen (31)',
              description:
                '3 Leben + Schwimmring! Verlierer der Runde verlieren Leben. Blitz (31) zieht allen anderen 1 Leben ab.',
              hint: 'Markiere den Verlierer mit „-1 Leben“ oder tippe bei 31 auf „Blitz“.',
              lose_life_btn: '-1 Leben',
              marked_loser: 'Verliert Leben',
              blitz_btn: 'Blitz!',
              blitz_tooltip: 'Blitz! (31) - Alle anderen aktiven Spieler verlieren 1 Leben',
              blitz_dialog_title: 'Blitz / Feuer!',
              blitz_history: 'Blitz von {{name}}! ({{others}} -1 Leben)',
              blitz_dialog_desc:
                'hat 31 / Blitz! Alle anderen aktiven Spieler verlieren sofort 1 Leben.',
              confirm_blitz: 'Blitz ausführen',
              select_loser_btn: 'Verlierer auswählen',
              deduct_lives_btn: 'Runde abschließen',
              lives_deducted: 'Leben abziehen',
              minus_life: 'Leben abziehen',
              plus_life: 'Leben hinzufügen',
              lost_life_desc: 'verliert 1 Leben',
              draw_title: 'Unentschieden',
              draw_desc: 'Alle sind in derselben Runde untergegangen – niemand gewinnt.',
            },
            ohell: {
              title: 'Oh Hell / Wizard',
              description:
                'Stiche vorhersagen! Richtige Ansagen belohnen mit 20 Bonuspunkten + 10P pro Stich. Abweichungen kosten Punkte.',
            },
            universal: {
              title: 'Universeller Punktezähler',
              description:
                'Freier Runden-Punktezähler für Rommé, Doppelkopf, Skat, Phase 10, Skyjo oder eigene Kartenspiele.',
            },
          },
        },
      },
      true,
      false,
    );

    i18next.addResourceBundle(
      'en',
      'translation',
      {
        games: {
          cards: {
            title: 'Card Games',
            help: {
              title: 'How to play',
              rules: [
                'Pick a card game and add the players.',
                'Schwimmen: everyone starts with lives; whoever loses a round loses a life and is out at zero.',
                'Oh Hell / Wizard: enter the bids before each round and the actual tricks afterwards; the scores are calculated.',
                'The universal counter keeps the score for any other card game.',
              ],
            },
            description:
              'Digital scorekeepers, life tracking (Schwimmen), and trick predictors (Oh Hell) for physical card games.',
            select_game: 'Select card game',
            players_title: 'Players',
            add_player_placeholder: 'New player name...',
            start_session: 'Start game',
            round: 'Round',
            cards_count: 'Cards',
            eliminated: 'Eliminated',
            swimming_status: 'Swimming (0 lives)',
            feuer: 'Feuer',
            feuer_tooltip: 'Feuer / 3 Aces (33 Points)',
            evaluate_round: 'Evaluate round',
            has_won: 'has won!',
            survived_all: 'Survived all rounds!',
            play_again: 'Play again',
            round_history: 'Round history',
            current_score: 'Current score',
            reset_delta: 'Reset to 0',
            undo: 'Undo',
            restart: 'Restart',
            restart_title: 'Restart this game?',
            restart_message: 'All rounds and points of this game will be deleted.',
            decrease_points: 'One point less for {{name}}',
            increase_points: 'One point more for {{name}}',
            phase_bidding: 'Trick bids (prediction)',
            phase_tricks: 'Results (tricks won)',
            total_bids: 'Total bids',
            bid_label: 'Bid',
            tricks_label: 'Tricks',
            continue_to_tricks: 'Lock bids & play round',
            complete_round: 'Complete round',
            game_finished: 'Game finished',
            score_table: 'Score table',
            add_round_points: 'Add round points',
            schwimmen: {
              title: 'Schwimmen (31)',
              description:
                '3 lives + swimming ring! Round losers lose a life. Blitz (31) costs all other players 1 life.',
              hint: 'Mark the round loser with “-1 Life” or tap “Blitz” on 31.',
              lose_life_btn: '-1 life',
              marked_loser: 'Loses life',
              blitz_btn: 'Blitz!',
              blitz_tooltip: 'Blitz! (31) - All other active players lose 1 life',
              blitz_dialog_title: 'Blitz / fire!',
              blitz_history: 'Blitz by {{name}}! ({{others}} -1 life)',
              blitz_dialog_desc:
                'called 31 / Blitz! All other active players immediately lose 1 life.',
              confirm_blitz: 'Execute blitz',
              select_loser_btn: 'Select loser',
              deduct_lives_btn: 'Complete round',
              lives_deducted: 'lives deducted',
              minus_life: 'Deduct life',
              plus_life: 'Add life',
              lost_life_desc: 'loses 1 life',
              draw_title: 'Draw',
              draw_desc: 'Everyone went under in the same round – nobody wins.',
            },
            ohell: {
              title: 'Oh Hell / Wizard',
              description:
                'Predict tricks! Correct predictions earn 20 bonus points + 10 pts per trick. Deviations lose points.',
            },
            universal: {
              title: 'Universal score tracker',
              description:
                'Freeform round-by-round score tracker for Rummy, Doppelkopf, Skat, Phase 10, Skyjo, or custom games.',
            },
          },
        },
      },
      true,
      false,
    );
  };

  if (i18next.isInitialized) {
    add();
  } else {
    i18next.on('initialized', add);
  }
};
