en: **Setup screens:** the line above the start button is there only while more of the page is behind it.
de: **Spiel einrichten:** Die Linie über dem Startknopf ist nur noch da, wenn dahinter noch etwas kommt.

- **The Start bar's shadow means something again** (#2382): on setup screens and in the party room it shows while content is behind the bar and fades out when the whole page fits or its end is reached. `StartGameBar` watches the end of the content with an `IntersectionObserver` (`useContentBehindBar`).
