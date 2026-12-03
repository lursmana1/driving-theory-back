import { STUDY_PLAN_HISTORY_MAX_STORED } from '../common/constants/study-plan.constants.js';
import type { StudyPlanProgress } from './study-plans.types.js';

/**
 * Writes of PUT /study-plans/me. Each is one statement that returns the new
 * `revision`, or no row when the write did not happen (conditional saves).
 * Wrapped in a CTE so TypeORM hands back plain rows for every command
 * (a bare UPDATE comes back as `[rows, count]`).
 *
 * Parameters: $1 userId, $2 categoryId, $3 dayCount, $4 startDay,
 * $5 examDay, $6 progress (JSON text), $7 updatedAt; $8 baseRevision
 * (update only). createdAt (when this plan was first saved) is the DB
 * default on insert and moves to `updatedAt` only when the write replaces
 * the plan with another one, so the history gets the right start time.
 *
 * A write that replaces the plan with a different one (category, length or
 * start day) first copies the old plan into `study_plan_history`, in the
 * same statement and only when the write happens (`ARCHIVE_REPLACED`).
 * Every CTE reads the table as it was before the statement.
 */

const COLUMNS = `"userId", "categoryId", "dayCount", "startDay", "examDay", progress, "updatedAt"`;
const VALUES = `$1::int, $2::smallint, $3::smallint, $4::date, $5::date, $6::jsonb, $7::timestamptz`;

const HISTORY_COLUMNS = `"userId", "categoryId", "dayCount", "startDay", "examDay", progress, "startedAt", "endedAt"`;

/** Only plans the user did something in are worth keeping. */
const HAS_PROGRESS = (row: string) =>
  `(${row}.progress->'done' <> '{}'::jsonb OR ${row}.progress->'tests' <> '{}'::jsonb)`;

/** The caller's plan before the write. */
const OLD_PLAN = `
old AS (
  SELECT "categoryId", "dayCount", "startDay", "examDay", progress, "createdAt"
  FROM study_plans
  WHERE "userId" = $1::int
)`;

/**
 * After `archived`: keep the newest STUDY_PLAN_HISTORY_MAX_STORED past plans.
 * The statement doesn't see the row `archived` just added, hence MAX - 1.
 */
const TRIM_HISTORY = `
trimmed AS (
  DELETE FROM study_plan_history
  WHERE EXISTS (SELECT 1 FROM archived)
    AND id IN (
      SELECT id FROM study_plan_history
      WHERE "userId" = $1::int
      ORDER BY "endedAt" DESC, id DESC
      OFFSET ${STUDY_PLAN_HISTORY_MAX_STORED - 1}
    )
)`;

/** After `saved`: archive `old` when the write replaced it with another plan. */
const ARCHIVE_REPLACED = `
archived AS (
  INSERT INTO study_plan_history (${HISTORY_COLUMNS})
  SELECT $1::int, old."categoryId", old."dayCount", old."startDay",
    old."examDay", old.progress, old."createdAt", $7::timestamptz
  FROM old CROSS JOIN saved
  WHERE (old."categoryId", old."dayCount", old."startDay")
      IS DISTINCT FROM ($2::smallint, $3::smallint, $4::date)
    AND ${HAS_PROGRESS('old')}
  RETURNING id
)`;

/** No `baseRevision` (clients before revisions): create or replace, last write wins. */
export const UPSERT_PLAN_SQL = `
WITH ${OLD_PLAN},
saved AS (
  INSERT INTO study_plans (${COLUMNS})
  VALUES (${VALUES})
  ON CONFLICT ("userId") DO UPDATE SET
    "categoryId" = EXCLUDED."categoryId",
    "dayCount" = EXCLUDED."dayCount",
    "startDay" = EXCLUDED."startDay",
    "examDay" = EXCLUDED."examDay",
    "createdAt" = CASE
      WHEN (study_plans."categoryId", study_plans."dayCount", study_plans."startDay")
        IS DISTINCT FROM (EXCLUDED."categoryId", EXCLUDED."dayCount", EXCLUDED."startDay")
      THEN EXCLUDED."updatedAt"
      ELSE study_plans."createdAt"
    END,
    progress = EXCLUDED.progress,
    "updatedAt" = EXCLUDED."updatedAt",
    revision = study_plans.revision + 1
  RETURNING revision
),
${ARCHIVE_REPLACED},
${TRIM_HISTORY}
SELECT revision FROM saved`;

/** `baseRevision: 0`: the client saw no plan; only creates. */
export const CREATE_PLAN_SQL = `
WITH saved AS (
  INSERT INTO study_plans (${COLUMNS})
  VALUES (${VALUES})
  ON CONFLICT ("userId") DO NOTHING
  RETURNING revision
)
SELECT revision FROM saved`;

/** `baseRevision > 0`: only when the row is still the one the client read. */
export const UPDATE_PLAN_SQL = `
WITH ${OLD_PLAN},
saved AS (
  UPDATE study_plans SET
    "categoryId" = $2::smallint,
    "dayCount" = $3::smallint,
    "startDay" = $4::date,
    "examDay" = $5::date,
    "createdAt" = CASE
      WHEN ("categoryId", "dayCount", "startDay")
        IS DISTINCT FROM ($2::smallint, $3::smallint, $4::date)
      THEN $7::timestamptz
      ELSE "createdAt"
    END,
    progress = $6::jsonb,
    "updatedAt" = $7::timestamptz,
    revision = revision + 1
  WHERE "userId" = $1::int AND revision = $8::int
  RETURNING revision
),
${ARCHIVE_REPLACED},
${TRIM_HISTORY}
SELECT revision FROM saved`;

/**
 * DELETE /study-plans/me: removes the plan and keeps it in the history
 * (when it has progress). $1 userId, $2 endedAt.
 */
export const DELETE_PLAN_SQL = `
WITH gone AS (
  DELETE FROM study_plans
  WHERE "userId" = $1::int
  RETURNING "categoryId", "dayCount", "startDay", "examDay", progress, "createdAt"
),
archived AS (
  INSERT INTO study_plan_history (${HISTORY_COLUMNS})
  SELECT $1::int, gone."categoryId", gone."dayCount", gone."startDay",
    gone."examDay", gone.progress, gone."createdAt", $2::timestamptz
  FROM gone
  WHERE ${HAS_PROGRESS('gone')}
  RETURNING id
),
${TRIM_HISTORY}
SELECT id FROM archived`;

export type PlanWriteValues = {
  userId: number;
  categoryId: number;
  dayCount: number;
  startDay: string;
  examDay: string | null;
  /** Already validated (`parsePlanProgress`). */
  progress: StudyPlanProgress;
  updatedAt: Date;
};

/** The statement for a save and its parameters, by `baseRevision`. */
export function planWriteQuery(
  v: PlanWriteValues,
  baseRevision?: number,
): { sql: string; params: unknown[] } {
  const params: unknown[] = [
    v.userId,
    v.categoryId,
    v.dayCount,
    v.startDay,
    v.examDay,
    JSON.stringify(v.progress),
    v.updatedAt,
  ];
  if (baseRevision == null) return { sql: UPSERT_PLAN_SQL, params };
  if (baseRevision === 0) return { sql: CREATE_PLAN_SQL, params };
  return { sql: UPDATE_PLAN_SQL, params: [...params, baseRevision] };
}
