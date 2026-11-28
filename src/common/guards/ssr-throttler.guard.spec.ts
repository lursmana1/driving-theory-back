import { ssrKeyMatches } from './ssr-throttler.guard';

describe('ssrKeyMatches', () => {
  it('accepts the exact key', () => {
    expect(ssrKeyMatches('secret-123', 'secret-123')).toBe(true);
  });

  it('rejects a wrong key, a different length and a missing header', () => {
    expect(ssrKeyMatches('secret-124', 'secret-123')).toBe(false);
    expect(ssrKeyMatches('secret', 'secret-123')).toBe(false);
    expect(ssrKeyMatches(undefined, 'secret-123')).toBe(false);
    expect(ssrKeyMatches(['secret-123'], 'secret-123')).toBe(false);
  });

  it('never matches when the server has no key set', () => {
    expect(ssrKeyMatches('', undefined)).toBe(false);
    expect(ssrKeyMatches('', '')).toBe(false);
    expect(ssrKeyMatches('anything', undefined)).toBe(false);
  });
});
