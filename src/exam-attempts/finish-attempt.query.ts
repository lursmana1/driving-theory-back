/**
 * POST /exam-attempts/:id/finish in one statement.
 *
 * Counts correct answers at write time (not from rows loaded earlier) and only
 * settles an attempt that is still open. The last answer's auto-complete in
 * SUBMIT_ANSWER_SQL carries the same `"completedAt" IS NULL` check, so when the
 * two race the first commit wins and the other one changes nothing; the caller
 * then re-reads the stored result instead of overwriting it.
 *
 * Wrapped in a CTE on purpose: TypeORM's `query()` returns `[rows, rowCount]` for a bare
 * UPDATE, but plain rows for a SELECT.
 *
 * $1 attempt id, $2 user id, $3 completedAt, $4 durationSeconds, $5 min correct to pass.
 */
export const FINISH_ATTEMPT_SQL = `
WITH settled AS (
UPDATE exam_attempts e
SET
  "completedAt" = $3::timestamptz,
  "durationSeconds" = $4::int,
  passed = (
    SELECT COUNT(*) FILTER (WHERE ua.correct)
    FROM user_answers ua
    WHERE ua."attemptId" = e.id
  ) >= $5::int
WHERE e.id = $1::int
  AND e."userId" = $2::int
  AND e."completedAt" IS NULL
RETURNING e."completedAt", e.passed, e."durationSeconds"
)
SELECT "completedAt", passed, "durationSeconds" FROM settled
`;

export type FinishAttemptRow = {
  completedAt: Date;
  passed: unknown;
  durationSeconds: unknown;
};
