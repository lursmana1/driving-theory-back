-- W3 (2026-11): one answer per question per exam attempt, enforced by the database.
-- The API already tolerates a concurrent double submit (INSERT ... ON CONFLICT DO NOTHING), but
-- without this constraint both inserts succeed: the answer is counted twice, question_progress is
-- updated twice and the attempt auto-completes one question early.
--
-- Same as `npm run db:ensure-user-answers-unique`. Idempotent, safe to re-run. Refuses (and changes
-- nothing) while duplicate rows exist; list them with:
--
--   SELECT "attemptId", "questionId", COUNT(*), array_agg(id ORDER BY id) AS ids
--   FROM user_answers GROUP BY 1, 2 HAVING COUNT(*) > 1;
--
-- Takes a short exclusive lock on user_answers while the unique index builds (seconds at today's size).

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_user_answers_attempt_question'
      AND conrelid = 'user_answers'::regclass
  ) THEN
    RAISE NOTICE 'uq_user_answers_attempt_question already exists';
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM user_answers
    GROUP BY "attemptId", "questionId"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'user_answers has duplicate (attemptId, questionId) rows; resolve them first (see the query at the top of this file)';
  END IF;

  ALTER TABLE user_answers
    ADD CONSTRAINT uq_user_answers_attempt_question UNIQUE ("attemptId", "questionId");
  RAISE NOTICE 'uq_user_answers_attempt_question added';
END $$;
