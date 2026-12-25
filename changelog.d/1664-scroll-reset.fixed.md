en: **Hub and settings:** a new page starts at the top, and back returns to where you were.
de: **Startseite und Einstellungen:** Eine neue Seite beginnt oben, und Zurück führt an die alte Stelle.

- **Scroll position follows the page** (#1664): hub, settings and "page not found" share one scroll box that kept its offset on every page change. It now starts at the top and restores the position per history entry on back and forward (`usePageScroll`).
