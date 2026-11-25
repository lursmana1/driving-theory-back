import { createHash } from 'node:crypto';
import { STUDY_PLAN_DAY_HASH_LENGTH } from '../../common/constants/study-plan.constants.js';
import type { PlanDay } from '../study-plans.types.js';

/**
 * Short fingerprint of what a plan day asks: its steps, lessons (with their
 * question and card ids), carried and optional tickets, and the day's
 * shuffle seed. Not its date. Saved progress keeps the hash a day had when
 * the user worked on it, so a later bank / card / builder change that
 * reshapes the day is detected (the client then starts that day fresh
 * unless it was finished). Same content → same hash on every server.
 */
export function dayHash(day: PlanDay, seed: number): string {
  const content = {
    kind: day.kind,
    seed,
    steps: day.steps.map((s) => [
      s.kind,
      s.lessonId ?? null,
      s.questionCount,
      s.cardCount ?? 0,
      s.examParts ?? null,
    ]),
    lessons: day.lessons.map((l) => [
      l.id,
      l.questionIds,
      l.cardIds,
      l.carryIds,
    ]),
    carryIds: day.carryIds,
    optionalIds: day.optionalIds,
  };
  return createHash('sha1')
    .update(JSON.stringify(content))
    .digest('hex')
    .slice(0, STUDY_PLAN_DAY_HASH_LENGTH);
}
