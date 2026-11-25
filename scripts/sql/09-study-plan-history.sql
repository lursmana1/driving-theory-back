-- study_plan_history (2026-11): plans a user left (picked another plan or reset), copied by the same
-- statement as the change. PUT/DELETE /study-plans/me write to it, so run this BEFORE deploying that API.
-- Same as `npm run db:ensure-study-plans -- --print-sql` (tail). Idempotent.

CREATE TABLE IF NOT EXISTS study_plan_history (
  id serial,
  "userId" integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  "categoryId" smallint NOT NULL,
  "dayCount" smallint NOT NULL,
  "startDay" date NOT NULL,
  "examDay" date NULL,
  progress jsonb NOT NULL,
  "startedAt" timestamptz NOT NULL,
  "endedAt" timestamptz NOT NULL,
  CONSTRAINT pk_study_plan_history PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS idx_study_plan_history_user
  ON study_plan_history ("userId", "endedAt");
