import { generateUUID } from '../uuid';
import { CompanionRequestError, NO_REASON } from './companionRequest';

/** Request the phone sends to the host over the WebRTC data channel. */
export interface PhoneApiRequest {
  type: 'api_request';
  reqId: string;
  path: string;
  options: RequestInit;
}

/** Host reply to a `PhoneApiRequest` (after chunk reassembly). */
export interface PhoneApiResponse {
  reqId: string;
  /** The server's status; 500 when the host got no answer from it. */
  status: number;
  data?: unknown;
  /** Missing when the server gave no reason. */
  error?: string;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

type ConnectedFlagWindow = { __melodiq_rtc_connected?: boolean };

/**
 * A host from before #1340 answers every failure with 500 and always with a text, the default one
 * when the server gave no reason. That is how a missing route looks there, so it counts as one: a
 * companion as old as its host keeps working. A dropped network and the errors of the companion
 * itself have another text; only a proxy's error page looks the same.
 */
const failureOf = ({ status, error }: PhoneApiResponse) =>
  status === 500 && error === NO_REASON
    ? new CompanionRequestError(404)
    : new CompanionRequestError(status, error);

/** The link to the host dropped while the request was open; its reply cannot arrive any more. */
export class PhoneHostDisconnectedError extends Error {
  constructor() {
    super('Connection to the host lost');
  }
}

const CONNECTION_TIMEOUT_MS = 30000;
// Chunked large responses need more time, and the request may wait for the link
const REQUEST_TIMEOUT_MS = 60000;

/**
 * Link between the Melodiq phone client and its host: the phone engine feeds in the
 * connection state, a sender and the host's replies; companion code asks for the connection
 * and sends API requests through it. Plain module, no React.
 */
export const createPhoneHostLink = () => {
  let connected = false;
  let sender: ((message: PhoneApiRequest) => void) | null = null;
  const connectListeners = new Set<() => void>();
  const pending = new Map<string, Pending>();

  const setConnected = (value: boolean) => {
    connected = value;
    // External contract: scripts/e2e/webrtc-multiplayer.mjs reads this global
    if (typeof window !== 'undefined') {
      (window as unknown as ConnectedFlagWindow).__melodiq_rtc_connected = value;
    }
    if (value) {
      [...connectListeners].forEach((listener) => listener());
      return;
    }
    const open = [...pending.values()];
    pending.clear();
    open.forEach(({ reject, timer }) => {
      clearTimeout(timer);
      reject(new PhoneHostDisconnectedError());
    });
  };

  const onConnected = (listener: () => void): (() => void) => {
    connectListeners.add(listener);
    return () => {
      connectListeners.delete(listener);
    };
  };

  const waitForConnection = (timeoutMs = CONNECTION_TIMEOUT_MS): Promise<void> =>
    new Promise((resolve, reject) => {
      if (connected) return resolve();
      let unsubscribe = () => {};
      const timer = setTimeout(() => {
        unsubscribe();
        reject(new Error('WebRTC connection timeout'));
      }, timeoutMs);
      unsubscribe = onConnected(() => {
        clearTimeout(timer);
        unsubscribe();
        resolve();
      });
    });

  /** Registers the sender; the returned function clears it only if it is still the registered one. */
  const setSender = (send: (message: PhoneApiRequest) => void): (() => void) => {
    sender = send;
    return () => {
      if (sender === send) sender = null;
    };
  };

  const request = (
    path: string,
    options: RequestInit,
    timeoutMs = REQUEST_TIMEOUT_MS,
  ): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const reqId = generateUUID();
      const timer = setTimeout(() => {
        pending.delete(reqId);
        reject(new Error('API Request Timeout'));
      }, timeoutMs);
      // Registered before sending so that a synchronous response finds its waiter
      pending.set(reqId, { resolve, reject, timer });
      // Without a sender or link the request is dropped; the timeout rejects
      if (sender && connected) sender({ type: 'api_request', reqId, path, options });
    });

  const deliverResponse = (response: PhoneApiResponse) => {
    const entry = pending.get(response.reqId);
    if (!entry) return;
    pending.delete(response.reqId);
    clearTimeout(entry.timer);
    if (response.status >= 200 && response.status < 300) {
      entry.resolve(response.data);
    } else {
      entry.reject(failureOf(response));
    }
  };

  return {
    setConnected,
    isConnected: () => connected,
    onConnected,
    waitForConnection,
    setSender,
    request,
    deliverResponse,
  };
};

const link = createPhoneHostLink();

export const setPhoneHostConnected = link.setConnected;
export const onPhoneHostConnected = link.onConnected;
export const waitForPhoneHostConnection = link.waitForConnection;
export const setPhoneHostSender = link.setSender;
export const requestViaPhoneHost = link.request;
export const deliverPhoneHostResponse = link.deliverResponse;
