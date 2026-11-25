import {
  IsInt,
  IsObject,
  IsOptional,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  STUDY_DAY_PATTERN,
  STUDY_PLAN_MAX_DAYS,
  STUDY_PLAN_MIN_DAYS,
  STUDY_PLAN_REVISION_MAX,
  STUDY_PLAN_SHIFT_MAX_DAYS,
} from '../../common/constants/study-plan.constants.js';

/**
 * PUT /study-plans/me: the whole saved plan (choice + progress). `done` and
 * `tests` (+ `mistakes`) are checked in depth by `parsePlanProgress` (keys, dates, scores).
 */
export class SavePlanDto {
  @IsInt()
  @Min(0)
  @Max(9)
  categoryId!: number;

  @IsInt()
  @Min(STUDY_PLAN_MIN_DAYS)
  @Max(STUDY_PLAN_MAX_DAYS)
  dayCount!: number;

  @MaxLength(10)
  @Matches(STUDY_DAY_PATTERN)
  startDay!: string;

  /** `@IsOptional` skips both null and undefined. */
  @IsOptional()
  @MaxLength(10)
  @Matches(STUDY_DAY_PATTERN)
  examDay?: string | null;

  @IsObject()
  done!: Record<string, unknown>;

  @IsObject()
  tests!: Record<string, unknown>;

  /** dayIndex → question ids to fix. Optional for older clients. */
  @IsOptional()
  @IsObject()
  mistakes?: Record<string, unknown>;

  /** Days the plan was moved forward after missed days. Optional for older clients. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(STUDY_PLAN_SHIFT_MAX_DAYS)
  shift?: number;

  /** dayIndex → day content hash. Checked by `parsePlanProgress`. Optional for older clients. */
  @IsOptional()
  @IsObject()
  dayHashes?: Record<string, unknown>;

  /** dayIndex → study day the day was finished. Optional for older clients. */
  @IsOptional()
  @IsObject()
  completed?: Record<string, unknown>;

  /**
   * The `revision` the client read: 0 = it saw no plan (create only), n =
   * overwrite only revision n, else 409 with the current plan. Absent:
   * create or replace (clients before revisions).
   */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(STUDY_PLAN_REVISION_MAX)
  baseRevision?: number;
}
