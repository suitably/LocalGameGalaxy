/**
 * What one broker missed while it was away [ID: MODULES-SYNC-MISSED-STATES]
 *
 * A topic holds one retained message, so only the last one of each topic counts. Who joins late at
 * that broker needs it once the broker is back.
 *
 * A connection may hang for a minute before it counts as closed. What was sent meanwhile stays
 * unconfirmed: the broker may have it or not. mqtt.js would send it again by itself on the next
 * connection, past everything here; `takeBack` prevents that where another device may have replaced
 * the state since (#2305).
 */
import type { MqttClient } from 'mqtt';

/** Told the topic, and `LastState.isOut`, instead of the broker getting the old message. */
export type MissedListener = (topic: string, isOut: () => boolean) => void;

/** The part of a published message that all brokers share. */
export interface LastState {
  send: () => void;
  /** Whether any broker confirmed it, so that another player may have answered it. */
  isOut: () => boolean;
}

export class MissedStates {
  private readonly missed = new Map<string, LastState>();
  /** Sent, neither confirmed nor failed. */
  private readonly unconfirmed = new Map<string, LastState>();
  /** The numbers mqtt.js gave the unconfirmed messages, also of states replaced since. */
  private readonly messageIds = new Set<number>();

  /** This broker is down and did not get the state. */
  isAway(topic: string, state: LastState): void {
    this.unconfirmed.delete(topic);
    this.missed.set(topic, state);
  }

  /**
   * The state is being sent to this broker. `stored` has to be called when mqtt.js has numbered the
   * message, `answered` when it was confirmed (`true`) or failed.
   */
  isSent(topic: string, state: LastState, client: MqttClient) {
    this.missed.delete(topic);
    this.unconfirmed.set(topic, state);
    let id: number | undefined;
    return {
      stored: () => {
        id = client.getLastMessageId();
        this.messageIds.add(id);
      },
      answered: (confirmed: boolean) => {
        if (id !== undefined) this.messageIds.delete(id);
        // A newer state of the topic is on its way or missed already.
        if (this.unconfirmed.get(topic) !== state) return;
        this.unconfirmed.delete(topic);
        if (!confirmed) this.missed.set(topic, state);
      },
    };
  }

  /** The connection closed: `client` forgets what is unconfirmed, which counts as missed then. */
  takeBack(client: MqttClient): void {
    for (const id of [...this.messageIds]) client.removeOutgoingMessage(id);
  }

  /**
   * The broker is back. What is in `sentAnyway` reaches it in another way. `isHeard`: whether this
   * device hears the others on a topic. If not, the listener could only wait, so a state no broker
   * confirmed goes out as it is: hardly anybody can have answered it, and they wait for it.
   */
  isBack(
    sentAnyway: ReadonlySet<string | null>,
    listener: MissedListener | null,
    isHeard: (topic: string) => boolean,
  ): void {
    const missed = [...this.missed].filter(([topic]) => !sentAnyway.has(topic));
    this.missed.clear();
    for (const [topic, { send, isOut }] of missed) {
      if (listener && (isOut() || isHeard(topic))) listener(topic, isOut);
      else send();
    }
  }
}
