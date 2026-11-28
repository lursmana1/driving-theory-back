import { describe, expect, it } from '@jest/globals';
import { FINISH_ATTEMPT_SQL } from './finish-attempt.query';
import { SUBMIT_ANSWER_SQL } from './submit-answer.query';

describe('FINISH_ATTEMPT_SQL', () => {
  it('is a single bound statement', () => {
    expect(FINISH_ATTEMPT_SQL).toContain('$1::int');
    expect(FINISH_ATTEMPT_SQL).toContain('$5::int');
    expect(FINISH_ATTEMPT_SQL).not.toMatch(/\$\{/);
  });

  it('is a SELECT, so TypeORM returns plain rows instead of [rows, count]', () => {
    expect(FINISH_ATTEMPT_SQL.trim().startsWith('WITH settled AS (')).toBe(
      true,
    );
    expect(FINISH_ATTEMPT_SQL).toContain('FROM settled');
  });

  it('only settles an open attempt owned by the caller', () => {
    const where = FINISH_ATTEMPT_SQL.slice(
      FINISH_ATTEMPT_SQL.indexOf('WHERE e.id'),
    );
    expect(where).toContain('e."userId" = $2::int');
    expect(where).toContain('e."completedAt" IS NULL');
  });

  it('counts correct answers at write time, not from an earlier read', () => {
    expect(FINISH_ATTEMPT_SQL).toContain('COUNT(*) FILTER (WHERE ua.correct)');
    expect(FINISH_ATTEMPT_SQL).toContain('ua."attemptId" = e.id');
  });
});

describe('SUBMIT_ANSWER_SQL auto-complete', () => {
  it('does not overwrite an attempt a finish already settled', () => {
    const start = SUBMIT_ANSWER_SQL.indexOf('completed AS (');
    const completed = SUBMIT_ANSWER_SQL.slice(
      start,
      SUBMIT_ANSWER_SQL.indexOf('RETURNING', start),
    );
    expect(completed).toContain('e."completedAt" IS NULL');
  });
});
