import i18next from 'i18next';

export const qwixxTranslations = {
  en: {
    games: {
      qwixx: {
        title: 'Color Rows',
        description:
          'Tactical dice-rolling score sheet game. Cross numbers, lock rows, and maximize your score!',
        roll: 'Roll',
        rolling: 'Rolling...',
        white_sum: 'White sum (all)',
        red: 'Red',
        yellow: 'Yellow',
        green: 'Green',
        blue: 'Blue',
        misses: 'Misses',
        misses_label: 'Misses (-5):',
        total: 'TOTAL',
        stairs: 'Stairs',
        bonus_red_yellow: 'Bonus Row Red-Yellow (counts for both rows)',
        bonus_green_blue: 'Bonus Row Green-Blue (counts for both rows)',
        select_sheet_title: 'Choose score sheet',
        select_sheet_subtitle:
          'Discover official editions, alternative layouts, and randomizer modes',
        select_preset: 'Sheet layout:',
        reroll_layout: 'Re-roll layout',
        random_block_button: 'Random sheet',
        random_pick_title: 'Pick a random sheet',
        random_pick_subtitle:
          'Let fate decide and jump right in with a random game mode and sheet layout!',
        pick_random_block: 'Play random sheet',
        random_block_in_mode: 'Random',
        active_badge: 'Active',
        apply_sheet: 'Select sheet',
        random_mode: 'Random mode',
        preview_title: 'SCORE SHEET PREVIEW',
        rules_crossing_title: 'Crossing & dice rules',
        rules_scoring_title: 'Scoring & special features',
        rules_tips_title: 'Tactical tip',
        rules_lock:
          'The lock number can only be crossed once the row already has {{count}} crosses.',
        view_rules: 'Read rules',
        play_this_sheet: 'Play this sheet',
        opponents: 'Opponents',
        tap_to_view: 'Tap to view full sheet',
        sheet: 'Score sheet',
        new_game: 'New game',
        room_connecting: 'Connecting to the host …',
        room_your_roll: 'Your roll',
        room_roll_of: '{{name}} rolls',
        room_cross: 'Cross what you want, then tap Done',
        room_waiting: 'Waiting for: {{names}}',
        room_done: 'Done',
        room_game_over: 'Game over',
        reset_confirm: 'Are you sure you want to reset your score sheet?',
        reset_action: 'Reset sheet',
        solo_mode: 'Digital sheet (solo)',
        multiplayer_mode: 'Multiplayer room',
        room_code: 'Room code',
        share_room: 'Share room',
        join_room: 'Join room',
        create_room: 'Create room',
        player_name: 'Player name',
        dice_roller: 'Dice roller',
        show_dice: 'Show dice',
        hide_dice: 'Hide dice',
        close_row_by_other: 'Close row (closed by another player, no point)',
        tap_die_hint: 'Tap a die to highlight crossable numbers',
        bonus_legend_title: 'Bonus icons & effects',
        active_shields: 'Active shields',
        bonus_shield_title: 'Miss shield',
        bonus_shield_desc: 'Automatically absorbs the next penalty miss (avoids -5 pts).',
        bonus_self_title: 'Instant cross',
        bonus_self_desc: 'Immediately places the next available cross in this row.',
        bonus_partner_title: 'Partner cross',
        bonus_partner_desc:
          'Immediately places the next available cross in the target partner row.',
        double_banner_title: 'Double numbers mode:',
        double_banner_desc:
          'Golden-bordered 2× boxes count as 2 crosses (XX) immediately when crossed!',
        longo_title: 'Color Rows XL (D8 Dice 1–8, Numbers 2–16):',
        longo_desc:
          'Lock numbers need 6 crosses before them (+1 bonus). White dice sum = Lucky Number ➔ Free cross in row with fewest crosses!',
        longo_short_desc: 'White dice sum = Lucky Number ➔ Free cross in row with fewest crosses',
        lucky_numbers: 'Lucky numbers',
        chains_title: 'Chains mode:',
        chains_desc:
          'Connected chain links (🔗1 to 🔗5) immediately cross the linked partner field in the other row when marked!',
        rules: {
          default: {
            crossing:
              'Cross numbers from left to right. White sum can be used in any row, colored dice only in matching color.',
            scoring:
              'Row score increases with total crosses: 1=1, 2=3, 3=6, ..., 12=78 pts. Misses: -5 pts each.',
            tip: 'Focus on 2 main rows and collect 5 crosses before the lock number.',
          },
          classic: {
            crossing:
              'Standard left-to-right crossing. White dice sum applies to any row; colored die plus white die applies to that color row only.',
            scoring:
              'Each row scores: 1=1, 2=3, 3=6, 4=10, 5=15, 6=21, 7=28, 8=36, 9=45, 10=55, 11=66, 12=78. Lock adds +1 cross and removes die.',
            tip: 'Try not to skip too many numbers early in your strong rows.',
          },
          gemixxt_a: {
            crossing:
              'Numbers remain in order (2-12 / 12-2), but colors shift in segments! Colored dice can only be placed on cells of that exact color.',
            scoring:
              "Score rows individually. Locking a row removes the die matching the color of that row's lock box.",
            tip: 'Keep an eye on the color transitions to plan your colored dice combinations.',
          },
          gemixxt_b: {
            crossing:
              'Row colors are uniform, but numbers are scrambled! Cross strictly from left to right according to the printed layout.',
            scoring:
              'Rows are locked with their rightmost number once at least 5 crosses are already placed before it.',
            tip: 'Check ahead carefully: numbers jump around unpredictably, so plan your jumps wisely.',
          },
          big_points: {
            crossing:
              'Bonus rows can be crossed if the corresponding number in at least one adjacent color row is already marked.',
            scoring:
              'Every cross in a bonus row adds to BOTH adjacent color row counts (e.g. Red-Yellow adds +1 to Red AND +1 to Yellow, up to 120 pts!).',
            tip: 'Fill numbers in adjacent color rows first to unlock massive bonus crosses.',
          },
          connected_stairs: {
            crossing:
              '11 stair fields form a continuous diagonal across all rows with a golden border. Cross them normally left-to-right.',
            scoring:
              'Crossed stair fields score as an independent 5th bonus category using the standard point formula (up to +66 pts).',
            tip: 'Target the diagonal stair cells whenever possible to earn huge 5th category bonus points.',
          },
          connected_chains: {
            crossing:
              'Crossing a linked chain cell immediately forces a free cross in the connected partner cell in the other row.',
            scoring: 'Standard row scoring minus penalty misses.',
            tip: 'Trigger chains to leap forward and earn extra marks in other rows without spending dice.',
          },
          double_sub: {
            crossing:
              'Every number has a secondary sub-box. If the main number is crossed and rolled again, you can check its sub-box.',
            scoring:
              "Sub-boxes add full extra crosses to that row's final count (up to 16+ crosses).",
            tip: 'Use duplicate rolls to supercharge your completed numbers.',
          },
          double_numbers: {
            crossing:
              'Designated boxes contain double numbers that count as 2 crosses immediately when marked.',
            scoring: 'Standard scoring with accelerated row count progression.',
            tip: 'Prioritize double number boxes to quickly reach the 5 crosses needed before the lock number.',
          },
          bonus: {
            crossing:
              'Special bonus icons grant instant perks when crossed (extra crosses, shields against misses, or doubling).',
            scoring: 'Bonus effects enhance your final score or mitigate penalties.',
            tip: 'Align your roll choices with the bonus icons for tactical advantages.',
          },
          longo: {
            crossing:
              'Cross numbers from left to right (2–16 / 16–2). When the white dice roll your Lucky Number, cross the next free number in the row with the fewest crosses!',
            scoring:
              'Standard triangular scoring for up to 16 crosses (up to 136 pts per row). Locking requires one of the last two numbers (15/16 or 3/2) with 6 crosses already before it.',
            tip: 'Watch the white dice rolls for your lucky numbers to gain extra crosses in your lagging rows.',
          },
          random_mix: {
            crossing: 'Dynamically generated balanced random layout with shuffled numbers per row.',
            scoring: 'Standard triangular scoring and rightmost lock rules.',
            tip: 'Analyze the generated sequence carefully before your first roll.',
          },
        },
        sheets: {
          classic: {
            name: 'Color Rows Classic',
            badge: 'Original',
            desc: 'Standard layout with 4 rows (Red & Yellow ascending 2-12, Green & Blue descending 12-2).',
          },
          gemixxt_a: {
            name: 'Gemixxt — Multi-Color',
            badge: 'Color shift',
            desc: 'Numbers are sorted normally, but row colors change in segments. Choose between Block 1 & Block 2.',
          },
          gemixxt_b: {
            name: 'Gemixxt — Mixed Numbers',
            badge: 'Wild order',
            desc: 'Row colors are uniform, but numbers are scrambled. Choose between Block 1, Block 2, or Block 3.',
          },
          big_points: {
            name: 'Big Points',
            badge: 'High score',
            desc: 'Includes 2 two-colored bonus rows. Crosses in bonus rows count towards both adjacent rows (up to 120 pts per row).',
          },
          connected_stairs: {
            name: 'Connected — Stairs',
            badge: '5th category',
            desc: '11 stair fields form a diagonal across all rows. Crossed stair fields score as a 5th bonus category (up to +66 pts).',
          },
          connected_chains: {
            name: 'Connected — Chains',
            badge: 'Linked pairs',
            desc: 'Connected cells link pairs across rows: crossing one forces crossing the linked target cell immediately.',
          },
          double_sub: {
            name: 'Double — Sub-Boxes',
            badge: 'Re-roll bonus',
            desc: 'Each number has a sub-box. If already crossed and rolled again, you can check the sub-box for extra points.',
          },
          double_numbers: {
            name: 'Double — Double Numbers',
            badge: 'Fast track',
            desc: 'Designated fields contain double numbers that count as 2 crosses at once.',
          },
          bonus: {
            name: 'Bonus Icons',
            badge: 'Special powers',
            desc: 'Special icons trigger chain actions, instant free crosses, or shields against penalty misses.',
          },
          longo: {
            name: 'Color Rows XL',
            badge: '8-Sided D8',
            desc: 'Official Longo block with 15 numbers (2–16), 8-sided D8 dice, and 2 individual Lucky Numbers.',
          },
          random_mix: {
            name: 'Randomizer (Custom Mix)',
            badge: 'Dynamic',
            desc: 'Generates a fresh, balanced scrambled layout for all four rows with a single tap.',
          },
        },
      },
    },
  },
  de: {
    games: {
      qwixx: {
        title: 'Farbreihen',
        description:
          'Taktisches Würfelspiel auf dem Wertungszettel. Kreuze Zahlen an, schließe Reihen ab und maximiere deine Punktzahl!',
        roll: 'Würfeln',
        rolling: 'Würfelt...',
        white_sum: 'Weiße Summe (Alle)',
        red: 'Rot',
        yellow: 'Gelb',
        green: 'Grün',
        blue: 'Blau',
        misses: 'Fehlwürfe',
        misses_label: 'Fehlwürfe (-5):',
        total: 'GESAMT',
        stairs: 'Treppe',
        bonus_red_yellow: 'Bonusreihe Rot-Gelb (zählt für beide Reihen)',
        bonus_green_blue: 'Bonusreihe Grün-Blau (zählt für beide Reihen)',
        select_sheet_title: 'Wertungsblock auswählen',
        select_sheet_subtitle:
          'Entdecke offizielle Editionen, alternative Layouts und den Zufallsgenerator',
        select_preset: 'Block-Layout:',
        reroll_layout: 'Neues Layout würfeln',
        random_block_button: 'Zufälliger Block',
        random_pick_title: 'Zufälligen Block spielen',
        random_pick_subtitle:
          'Lass das Schicksal entscheiden und starte direkt mit einer zufälligen Edition und Anordnung!',
        pick_random_block: 'Zufälligen Block spielen',
        random_block_in_mode: 'Zufall',
        active_badge: 'Aktiv',
        apply_sheet: 'Block wählen',
        random_mode: 'Zufalls-Modus',
        preview_title: 'VORSCHAU DES WERTUNGSBLOCKS',
        rules_crossing_title: 'Ankreuz- & Würfelregeln',
        rules_scoring_title: 'Wertung & Besonderheiten',
        rules_tips_title: 'Taktik-Tipp',
        rules_lock:
          'Die Schlusszahl darf erst angekreuzt werden, wenn in der Reihe schon {{count}} Kreuze stehen.',
        view_rules: 'Regeln lesen',
        play_this_sheet: 'Diesen Block spielen',
        opponents: 'Mitspieler',
        tap_to_view: 'Tippen für Details',
        sheet: 'Farbreihen-Zettel',
        new_game: 'Neues Spiel',
        room_connecting: 'Verbinde mit dem Host …',
        room_your_roll: 'Du würfelst',
        room_roll_of: '{{name}} würfelt',
        room_cross: 'Kreuze an, was du willst, dann tippe auf Fertig',
        room_waiting: 'Warte auf: {{names}}',
        room_done: 'Fertig',
        room_game_over: 'Spiel vorbei',
        reset_confirm: 'Möchtest du deinen Zettel wirklich zurücksetzen?',
        reset_action: 'Zettel zurücksetzen',
        solo_mode: 'Digitaler Block (Solo)',
        multiplayer_mode: 'Mehrspieler-Raum',
        room_code: 'Raum-Code',
        share_room: 'Raum teilen',
        join_room: 'Raum beitreten',
        create_room: 'Raum erstellen',
        player_name: 'Spielername',
        dice_roller: 'Würfelbecher',
        show_dice: 'Würfel anzeigen',
        hide_dice: 'Würfel verbergen',
        close_row_by_other: 'Reihe schließen (von anderem Spieler geschlossen, kein Punkt)',
        tap_die_hint: 'Tippe auf einen Würfel, um ankreuzbare Zahlen hervorzuheben',
        bonus_legend_title: 'Bonus-Symbole & Effekte',
        active_shields: 'Aktive Schutzschilde',
        bonus_shield_title: 'Schutzschild',
        bonus_shield_desc: 'Fängt den nächsten Fehlwurf automatisch ab (-5 Pkt vermieden).',
        bonus_self_title: 'Sofort-Kreuz',
        bonus_self_desc: 'Setzt sofort das nächste freie Kreuz in dieser Reihe.',
        bonus_partner_title: 'Partner-Kreuz',
        bonus_partner_desc:
          'Setzt sofort das nächste freie Kreuz in der angegebenen Partner-Reihe.',
        double_banner_title: 'Doppelzahlen-Modus:',
        double_banner_desc:
          'Die golden umrandeten 2×-Felder zählen beim Ankreuzen sofort als 2 Kreuze (XX) für die Reihe!',
        longo_title: 'Farbreihen XL (D8-Würfel 1–8, Zahlen 2–16):',
        longo_desc:
          'Schlusszahlen brauchen 6 Kreuze davor (+1 Bonus). Weiße Würfelsumme = Glückszahl ➔ Freies Kreuz in der Reihe mit den wenigsten Kreuzen!',
        longo_short_desc: 'Weiße Summe = Glückszahl ➔ Freies Kreuz in Reihe mit wenigsten Kreuzen',
        lucky_numbers: 'Glückszahlen',
        chains_title: 'Ketten-Modus:',
        chains_desc:
          'Verbundene Ketten (🔗1 bis 🔗6) kreuzen beim Markieren sofort das Partnerfeld in der anderen Reihe mit an!',
        rules: {
          default: {
            crossing:
              'Kreuze von links nach rechts setzen. Die Summe der weißen Würfel darf überall genutzt werden, der Farbwürfel nur in der passenden Zeile.',
            scoring:
              'Punkte steigen exponentiell mit der Anzahl der Kreuze: 1=1, 2=3, 3=6, ..., 12=78 Punkte. Fehlwürfe geben je -5 Punkte.',
            tip: 'Konzentriere dich auf 2 Reihen und sammle 5 Kreuze vor der Schlusszahl.',
          },
          classic: {
            crossing:
              'Klassisches Ankreuzen von links nach rechts. Weiße Würfelsumme gilt für alle Zeilen, Farbwürfel + Weiß nur für die jeweilige Farbe.',
            scoring:
              'Punkte je Reihe: 1=1, 2=3, 3=6, 4=10, 5=15, 6=21, 7=28, 8=36, 9=45, 10=55, 11=66, 12=78. Schloss gibt +1 Kreuz und entfernt den Würfel.',
            tip: 'Überspringe in deinen starken Farben am Anfang nicht zu viele Zahlen.',
          },
          gemixxt_a: {
            crossing:
              'Zahlen bleiben sortiert (2–12 / 12–2), aber die Farben wechseln in Segmenten! Farbwürfel dürfen nur auf Feldern ihrer eigenen Farbe genutzt werden.',
            scoring:
              'Jede Zeile wird regulär gewertet. Beim Schließen einer Reihe wird der Farbwürfel der Abschlussfarbe entfernt.',
            tip: 'Achte genau auf die Farbwechsel, um Farbwürfel für verschiedene Zeilen taktisch einzusetzen.',
          },
          gemixxt_b: {
            crossing:
              'Reihenfarben sind einheitlich, aber die Zahlen sind wild gewürfelt! Es muss streng von links nach rechts angekreuzt werden.',
            scoring:
              'Reihen werden mit ihrer letzten rechten Zahl abgeschlossen, wenn davor schon mind. 5 Kreuze stehen.',
            tip: 'Prüfe vor jedem Kreuz, welche Zahlen rechts noch kommen, um nicht versehentlich wertvolle Zahlen abzuschneiden.',
          },
          big_points: {
            crossing:
              'Bonusreihen dürfen angekreuzt werden, wenn in derselben Spalte mindestens ein Feld der angrenzenden Farbreihen markiert ist.',
            scoring:
              'Jedes Kreuz in einer Bonusreihe zählt für BEIDE Nachbarfarben (z. B. Rot-Gelb zählt für Rot UND Gelb, bis zu 120 Punkte pro Reihe!).',
            tip: 'Schließe erst Zahlen in den Farbreihen ab, um die doppelt zählenden Bonusfelder freizuschalten.',
          },
          connected_stairs: {
            crossing:
              '11 Treppenfelder bilden eine Diagonale quer über alle Reihen. Werden wie normale Felder von links nach rechts bespielt.',
            scoring:
              'Alle angekreuzten Treppenfelder werden als 5. Wertungskategorie nach der Standard-Punktetabelle gewertet (bis zu +66 Bonuspunkte!).',
            tip: 'Nimm Treppenfelder bevorzugt mit, um die zusätzliche 5. Wertung voll auszuschöpfen.',
          },
          connected_chains: {
            crossing:
              'Kreuzt du ein Kettenfeld an, MUSS sofort auch das verbundene Partnerfeld in der anderen Reihe markiert werden.',
            scoring: 'Reguläre 4-Reihen-Wertung abzüglich Fehlwürfe.',
            tip: 'Nutze Ketten, um ohne Würfelekombination kostenlose Kreuze in Partnerreihen zu setzen.',
          },
          double_sub: {
            crossing:
              'Jedes Zahlenfeld besitzt ein Unterkästchen. Ist die Hauptzahl markiert, darf bei erneutem Wurf das Unterkästchen angekreuzt werden.',
            scoring:
              'Zusatzkästchen zählen als vollwertige Extrakreuze für die jeweilige Reihe (bis zu 16+ Kreuze).',
            tip: 'Nutze doppelt gewürfelte Zahlen, um zusätzliche Kreuze zu sammeln.',
          },
          double_numbers: {
            crossing:
              'Doppelzahlen-Felder zählen beim Ankreuzen sofort als 2 Kreuze für die Reihe.',
            scoring:
              'Standardwertung mit schnellerem Erreichen der 5 Kreuze, die vor der Schlusszahl nötig sind.',
            tip: 'Setze vorrangig auf Doppelzahlen, um die Reihe rasch zu sperren.',
          },
          bonus: {
            crossing:
              'Spezialsymbole auf den Zahlenfeldern gewähren Sofort-Boni: Sofort-Kreuze in derselben Reihe, Partner-Kreuze in anderen Farben oder Schutzschilde vor Fehlwürfen.',
            scoring: 'Boni verbessern das Endergebnis oder schützen vor Punktabzügen.',
            tip: 'Richte deine Züge strategisch an den Bonussymbolen aus.',
          },
          longo: {
            crossing:
              'Ankreuzen von links nach rechts (2–16 / 16–2). Bei Wurf einer deiner zwei Glückszahlen mit den weißen Würfeln darf das nächste freie Feld in der Reihe mit den wenigsten Kreuzen markiert werden!',
            scoring:
              'Punkte steigen bis zu 16 Kreuzen (bis zu 136 Pkt pro Reihe!). Das Sperren einer Reihe erfordert eine der letzten beiden Zahlen (15/16 bzw. 3/2) mit schon mindestens 6 Kreuzen davor.',
            tip: 'Nutze deine Glückszahlen geschickt, um Reihen aufzuholen, in denen du noch wenige Kreuze hast.',
          },
          random_mix: {
            crossing:
              'Dynamisch generierte, ausgewogene Zufalls-Anordnung mit gemischten Zahlen je Farbreihe.',
            scoring: 'Klassische Wertung und Schließen mit der ganz rechten Zahl.',
            tip: 'Verschaffe dir vor dem ersten Wurf einen Überblick über die generierte Reihenfolge.',
          },
        },
        sheets: {
          classic: {
            name: 'Farbreihen Klassisch',
            badge: 'Original',
            desc: 'Klassischer Standard-Block mit 4 Farbreihen (Rot & Gelb aufsteigend 2–12, Grün & Blau absteigend 12–2).',
          },
          gemixxt_a: {
            name: 'Gemixxt — Mehrfarbig',
            badge: 'Farbwechsel',
            desc: 'Zahlen bleiben sortiert, aber die Farben wechseln in Segmenten. Wähle zwischen Block 1 und Block 2.',
          },
          gemixxt_b: {
            name: 'Gemixxt — Gemischte Zahlen',
            badge: 'Zahlenchaos',
            desc: 'Reihenfarben bleiben einheitlich, aber die Zahlen sind wild gemischt. Wähle zwischen Block 1, Block 2 oder Block 3.',
          },
          big_points: {
            name: 'Big Points',
            badge: 'High Score',
            desc: '2 zweifarbige Bonusreihen. Kreuze in Bonusreihen zählen für beide Nachbarfarben (bis zu 120 Pkt pro Reihe).',
          },
          connected_stairs: {
            name: 'Connected — Treppe',
            badge: '5. Wertung',
            desc: '11 Treppenfelder bilden eine Diagonale über alle Reihen. Treppenkreuze zählen als 5. Kategorie (bis zu +66 Pkt).',
          },
          connected_chains: {
            name: 'Connected — Kette',
            badge: 'Verkettet',
            desc: 'Verbundene Zahlenpaare: Das Ankreuzen eines Kettenfeldes zwingt sofort zum Kreuz im Partnerfeld.',
          },
          double_sub: {
            name: 'Double — Zusatzkästchen',
            badge: 'Zweitwurf',
            desc: 'Jedes Zahlenfeld hat ein Unterkästchen. Bei erneutem Würfeln derselben Zahl darf das Zusatzkästchen markiert werden.',
          },
          double_numbers: {
            name: 'Double — Doppelzahlen',
            badge: 'Turbo',
            desc: 'Bestimmte Felder tragen Doppelzahlen und zählen beim Ankreuzen direkt als 2 Kreuze.',
          },
          bonus: {
            name: 'Bonus-Symbole',
            badge: 'Sondereffekte',
            desc: 'Spezialsymbole gewähren Kettenreaktionen, Gratis-Kreuze oder Schutz vor Fehlwürfen.',
          },
          longo: {
            name: 'Farbreihen XL',
            badge: '8-Seitig D8',
            desc: 'Offizieller Longo-Block mit 15 Zahlen (2–16), 8-seitigen D8-Würfeln und 2 persönlichen Glückszahlen.',
          },
          random_mix: {
            name: 'Randomizer (Eigene Mischung)',
            badge: 'Dynamisch',
            desc: 'Erzeugt per Knopfdruck eine neue, gültig gemischte Zahlenanordnung für alle vier Reihen.',
          },
        },
      },
    },
  },
};

let qwixxI18nInitialized = false;

export const initQwixxI18n = () => {
  if (qwixxI18nInitialized) return;

  const add = () => {
    i18next.addResourceBundle('en', 'translation', qwixxTranslations.en, true, true);
    i18next.addResourceBundle('de', 'translation', qwixxTranslations.de, true, true);
    qwixxI18nInitialized = true;
  };

  if (i18next.isInitialized) {
    add();
  } else {
    i18next.on('initialized', add);
  }
};
