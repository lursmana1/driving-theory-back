import { parsePlanProgress } from './progress.util';

describe('parsePlanProgress', () => {
  it('keeps valid progress and drops unknown fields', () => {
    const out = parsePlanProgress(
      {
        done: { '0': { '0': '2026-11-04', '3': '2026-11-04' } },
        tests: { '0': { correct: 18, total: 20, passed: true, extra: 1 } },
      },
      14,
    );
    expect(out).toEqual({
      done: { '0': { '0': '2026-11-04', '3': '2026-11-04' } },
      tests: { '0': { correct: 18, total: 20, passed: true } },
      mistakes: {},
    });
  });

  it('accepts an empty plan', () => {
    expect(parsePlanProgress({ done: {}, tests: {} }, 7)).toEqual({
      done: {},
      tests: {},
      mistakes: {},
    });
  });

  it('keeps day mistakes, deduped, and drops empty lists', () => {
    const out = parsePlanProgress(
      { done: {}, tests: {}, mistakes: { '0': [5, 7, 5], '1': [] } },
      7,
    );
    expect(out?.mistakes).toEqual({ '0': [5, 7] });
  });

  it.each([
    ['not a list', { '0': 5 }],
    ['day past the plan', { '7': [1] }],
    ['id not a positive int', { '0': [0] }],
    ['id as a string', { '0': ['5'] }],
    ['too many ids', { '0': Array.from({ length: 301 }, (_, i) => i + 1) }],
    ['a list instead of days', [1, 2]],
    ['id not an integer', { '0': [1.5] }],
    [
      'too many ids over all days',
      Object.fromEntries(
        ['0', '1', '2', '3'].map((d) => [
          d,
          Array.from({ length: 300 }, (_, i) => Number(d) * 1000 + i + 1),
        ]),
      ),
    ],
  ])('rejects mistakes: %s', (_label, mistakes) => {
    expect(parsePlanProgress({ done: {}, tests: {}, mistakes }, 7)).toBeNull();
  });

  it('treats missing or null mistakes as none', () => {
    for (const mistakes of [undefined, null]) {
      expect(
        parsePlanProgress({ done: {}, tests: {}, mistakes }, 7)?.mistakes,
      ).toEqual({});
    }
  });

  it.each([
    ['day past the plan', { done: { '14': {} }, tests: {} }],
    ['negative / non-numeric day', { done: { x: {} }, tests: {} }],
    ['day key with a leading zero', { done: { '01': {} }, tests: {} }],
    ['step out of range', { done: { '0': { '40': '2026-11-04' } }, tests: {} }],
    ['bad date', { done: { '0': { '0': '2026-02-30' } }, tests: {} }],
    ['date not a string', { done: { '0': { '0': 5 } }, tests: {} }],
    ['steps not an object', { done: { '0': ['2026-11-04'] }, tests: {} }],
    [
      'correct > total',
      { done: {}, tests: { '0': { correct: 9, total: 5, passed: true } } },
    ],
    [
      'test too big',
      { done: {}, tests: { '0': { correct: 1, total: 41, passed: false } } },
    ],
    [
      'passed not boolean',
      { done: {}, tests: { '0': { correct: 1, total: 2, passed: 'yes' } } },
    ],
    ['done is an array', { done: [], tests: {} }],
    ['tests is null', { done: {}, tests: null }],
  ])('rejects %s', (_label, input) => {
    expect(parsePlanProgress(input, 14)).toBeNull();
  });

  it('keeps a positive shift and drops a zero one', () => {
    expect(
      parsePlanProgress({ done: {}, tests: {}, shift: 3 }, 14)?.shift,
    ).toBe(3);
    expect(
      parsePlanProgress({ done: {}, tests: {}, shift: 0 }, 14),
    ).not.toHaveProperty('shift');
  });

  it.each([
    ['negative', -1],
    ['past the max', 366],
    ['not an int', 1.5],
    ['a string', '2'],
  ])('rejects a shift that is %s', (_label, shift) => {
    expect(parsePlanProgress({ done: {}, tests: {}, shift }, 14)).toBeNull();
  });

  it('keeps day hashes and finished days', () => {
    const out = parsePlanProgress(
      {
        done: {},
        tests: {},
        dayHashes: { '0': 'a1b2c3d4e5f6' },
        completed: { '0': '2026-11-20' },
      },
      7,
    );
    expect(out?.dayHashes).toEqual({ '0': 'a1b2c3d4e5f6' });
    expect(out?.completed).toEqual({ '0': '2026-11-20' });
  });

  it.each([
    ['a short hash', { dayHashes: { '0': 'abc' } }],
    ['an upper-case hash', { dayHashes: { '0': 'A1B2C3D4E5F6' } }],
    ['a hash for a day past the plan', { dayHashes: { '7': 'a1b2c3d4e5f6' } }],
    ['completed not a date', { completed: { '0': 'yesterday' } }],
    ['completed not a map', { completed: ['2026-11-20'] }],
  ])('rejects %s', (_label, extra) => {
    expect(parsePlanProgress({ done: {}, tests: {}, ...extra }, 7)).toBeNull();
  });
});
