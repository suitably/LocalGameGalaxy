import { describe, expect, it } from 'vitest';
import { parseTvRemoteCommand } from './tvCommands';

describe('parseTvRemoteCommand', () => {
  it('accepts the payload-free commands, also with the old empty value', () => {
    expect(parseTvRemoteCommand({ command: 'PAUSE' })).toEqual({ command: 'PAUSE' });
    expect(parseTvRemoteCommand({ command: 'RESUME', value: {} })).toEqual({ command: 'RESUME' });
    expect(parseTvRemoteCommand({ command: 'NEXT', value: {} })).toEqual({ command: 'NEXT' });
  });

  it('reads the download wait payload', () => {
    expect(
      parseTvRemoteCommand({ command: 'WAIT_FOR_DOWNLOAD', value: { title: 'T', artist: 'A' } }),
    ).toEqual({ command: 'WAIT_FOR_DOWNLOAD', value: { title: 'T', artist: 'A' } });
  });

  it('rejects unknown commands and malformed payloads', () => {
    expect(parseTvRemoteCommand(undefined)).toBeNull();
    expect(parseTvRemoteCommand('PAUSE')).toBeNull();
    expect(parseTvRemoteCommand({ command: 'SEEK' })).toBeNull();
    expect(parseTvRemoteCommand({ command: 'WAIT_FOR_DOWNLOAD' })).toBeNull();
    expect(parseTvRemoteCommand({ command: 'WAIT_FOR_DOWNLOAD', value: { title: 1 } })).toBeNull();
  });
});
