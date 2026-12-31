en: Server on macOS and Windows: it says when another program has its port, instead of showing a dead pairing link.
de: Server auf macOS und Windows: Er meldet, wenn ein anderes Programm seinen Port hat, statt vergeblich zu koppeln.

- **A port taken on localhost only is noticed** (#2480): macOS and Windows let the server listen beside a program that has the port on `127.0.0.1` or `::1` only, and the pairing link reached that program. The server now looks for one before it opens the port and ends with the sentence for a taken port.
