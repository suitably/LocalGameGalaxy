/** The part of the fork this app uses; the package ships no types. `lite.js` has data channels only. */
declare module '@thaunknown/simple-peer/lite.js' {
  export interface PeerOptions {
    initiator?: boolean;
    channelConfig?: RTCDataChannelInit;
    channelName?: string;
    config?: RTCConfiguration;
    offerOptions?: RTCOfferOptions;
    answerOptions?: RTCAnswerOptions;
    sdpTransform?: (sdp: string) => string;
    trickle?: boolean;
    allowHalfTrickle?: boolean;
    objectMode?: boolean;
  }

  export interface SignalData {
    type?: 'offer' | 'answer' | 'pranswer' | 'rollback';
    sdp?: string;
    candidate?: RTCIceCandidateInit;
  }

  export default class Peer {
    constructor(opts?: PeerOptions);
    readonly connected: boolean;
    /** The channel's `bufferedAmount`: bytes the browser has not sent yet; 0 without a channel. */
    readonly bufferSize: number;
    readonly destroyed: boolean;
    /** True from the call of `destroy` on, also once `destroyed`. */
    readonly destroying: boolean;
    signal(data: SignalData): void;
    send(data: string | ArrayBuffer | ArrayBufferView): void;
    destroy(err?: Error): void;
    /** Private in the fork: how it ends itself after an error or a lost connection. */
    __destroy(err?: Error): void;
    on(event: 'signal', listener: (data: SignalData) => void): this;
    on(event: 'connect', listener: () => void): this;
    on(event: 'data', listener: (data: Uint8Array | string) => void): this;
    on(event: 'close', listener: () => void): this;
    on(event: 'error', listener: (err: Error) => void): this;
    on(event: string, listener: (...args: never[]) => void): this;
    once(event: 'connect', listener: () => void): this;
    once(event: string, listener: (...args: never[]) => void): this;
    off(event: string, listener: (...args: never[]) => void): this;
  }
}
