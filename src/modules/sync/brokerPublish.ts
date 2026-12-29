/**
 * Hands one sealed message to every broker [ID: MODULES-SYNC-BROKER-PUBLISH]
 *
 * The connected ones get it now. One that is down gets a retained message once it is back, or its
 * mailbox's listener is told (`missedStates.ts`). With none connected the outbox keeps it.
 */
import type { MqttClient } from 'mqtt';
import type { LastState, MissedStates } from './missedStates';
import type { OfflineOutbox, OutboxMessage } from './offlineOutbox';

/** One broker connection. */
export interface BrokerLink {
  client: MqttClient;
  /** The last retained message per topic that this broker has not confirmed (it was down). */
  missed: MissedStates;
}

/** A message for the first broker that connects. */
export interface WaitingMessage extends OutboxMessage {
  send: (link: BrokerLink) => void;
}

export interface BrokerMessage {
  topic: string;
  wire: string;
  retain: boolean;
  /** See `OutboxMessage`. */
  slot: string | null;
  /** A broker confirmed it; once per broker. */
  onTaken: () => void;
  onFailed: (err: Error) => void;
}

/** Resolves with `true` when the first broker confirms, with `false` once none is left to. */
export function publishToBrokers(
  links: BrokerLink[],
  outbox: OfflineOutbox<WaitingMessage>,
  { topic, wire, retain, slot, onTaken, onFailed }: BrokerMessage,
): Promise<boolean> {
  return new Promise((resolve) => {
    const connected = links.filter(({ client }) => client.connected);
    let unanswered = connected.length;
    let isOut = false;
    const stateFor = (link: BrokerLink): LastState => ({
      send: () => send(link),
      isOut: () => isOut,
    });
    const send = (link: BrokerLink) => {
      const sent = retain ? link.missed.isSent(topic, stateFor(link), link.client) : null;
      link.client.publish(topic, wire, { qos: 1, retain, cbStorePut: sent?.stored }, (err) => {
        unanswered -= 1;
        sent?.answered(!err);
        if (err) {
          onFailed(err);
          if (unanswered <= 0) resolve(false);
          return;
        }
        isOut = true;
        onTaken();
        resolve(true);
      });
    };
    for (const link of retain ? links : [])
      if (!link.client.connected) link.missed.isAway(topic, stateFor(link));
    if (connected.length > 0) {
      outbox.forget(slot);
      connected.forEach(send);
    } else outbox.add({ slot, send, resolve });
  });
}
