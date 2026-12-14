import { describe, expect, it } from 'vitest';
import { readConnectionParams } from './useServerUrlAutoConnect';

describe('readConnectionParams', () => {
  it('reads an http(s) server URL and token and keeps the other parameters', () => {
    const found = readConnectionParams(
      '?serverUrl=http%3A%2F%2Fserver.example%3A3000%2F&token=%20test-token%20&keep=1',
    );
    expect(found).toEqual({
      serverUrl: 'http://server.example:3000',
      token: 'test-token',
      rejectedServerUrl: false,
      found: true,
      remainingQuery: '?keep=1',
    });
  });

  it('accepts the legacy parameter names', () => {
    expect(readConnectionParams('?helperUrl=https%3A%2F%2Fserver.example').serverUrl).toBe(
      'https://server.example',
    );
    expect(readConnectionParams('?server=https%3A%2F%2Fserver.example&apiKey=k')).toMatchObject({
      serverUrl: 'https://server.example',
      token: 'k',
      remainingQuery: '',
    });
  });

  it.each(['javascript%3Aalert(1)', 'data%3Atext%2Fhtml%2Cx', 'server.example%3A3000'])(
    'rejects %s as server URL but still removes it from the query',
    (value) => {
      expect(readConnectionParams(`?serverUrl=${value}&keep=1`)).toEqual({
        serverUrl: null,
        token: null,
        rejectedServerUrl: true,
        found: true,
        remainingQuery: '?keep=1',
      });
    },
  );

  it('reports nothing for a query without connection parameters', () => {
    expect(readConnectionParams('?room=ABC')).toMatchObject({ found: false, serverUrl: null });
  });
});
