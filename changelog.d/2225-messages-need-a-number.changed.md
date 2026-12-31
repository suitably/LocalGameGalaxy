en: **Party room:** Every device now needs version 1.7 or newer; moves from older versions no longer arrive.
de: **Party-Raum:** Alle Geräte brauchen jetzt Version 1.7 oder neuer; Züge älterer Versionen kommen nicht mehr an.

- **Room messages without a number are dropped** (#2225, ADR-0009 decision 7): versions before 1.7.0 send moves without a number, and such a message could be recorded at a public broker and repeated. They were accepted for one release. Last states, which the brokers keep, still have none and arrive as before. The lobby still names the players whose app is too old.
