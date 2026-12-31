import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import { companionErrorText } from './companionErrorText';
import { CompanionRequestError } from './companionRequest';

const t = ((key: string) => key) as unknown as TFunction;

describe('companionErrorText', () => {
  it.each([
    [401, 'denied'],
    [403, 'denied'],
    [404, 'not_found'],
    [409, 'rejected'],
    [502, 'failed'],
  ])('says %i as server.error.%s', (status, kind) => {
    expect(companionErrorText(t, new CompanionRequestError(status))).toBe(`server.error.${kind}`);
  });

  it("keeps the server's words as a detail", () => {
    const error = new CompanionRequestError(403, 'Permission denied');
    expect(companionErrorText(t, error)).toBe('server.error.denied (Permission denied)');
  });

  it.each([new TypeError('Failed to fetch'), new Error('API Request Timeout')])(
    'says that no server answered (%s)',
    (error) => {
      expect(companionErrorText(t, error, 'fallback')).toBe('server.error.offline');
    },
  );

  it('leaves other errors to the fallback, else their message', () => {
    expect(companionErrorText(t, new Error('boom'), 'fallback')).toBe('fallback');
    expect(companionErrorText(t, new Error('boom'))).toBe('boom');
  });
});
