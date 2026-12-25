en: **Browser tab and screen reader** now know the page: its name in the tab and history, and its language.
de: **Browser-Tab und Screenreader** kennen jetzt die Seite: ihren Namen in Tab und Verlauf und ihre Sprache.

- **Language, title, heading and focus follow the page** (#1393): `<html lang>` is the app language, `document.title` is "page – Nexumia" from `usePageTitle`, the header title is the page's only `h1` (visually hidden beside a custom header title), and opening another page moves the focus to the main content unless the page or a dialog has it.
