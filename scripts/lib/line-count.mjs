/**
 * Line count of the component budget, the same number `wc -l` shows [ID: SCRIPT-LINE-COUNT]:
 * the newline that ends the last line (Prettier writes one) does not start another line.
 *
 * @param {string} content
 * @returns {number}
 */
export function countLines(content) {
  if (content === '') return 0;
  return content.split('\n').length - (content.endsWith('\n') ? 1 : 0);
}
