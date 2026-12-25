/**
 * Runs one handler of a received message. An exception is logged and goes no further, so a
 * failing handler hides neither its error nor the message (or the rest of the chunk) from others.
 * Only the message type is logged: the payload can hold names and hidden game state.
 */
export function runMessageHandler(
  source: string,
  messageType: string | undefined,
  handler: () => void,
): void {
  try {
    handler();
  } catch (error) {
    console.error(`[${source}] Message handler failed:`, messageType, error);
  }
}
