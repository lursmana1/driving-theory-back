import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { OptionalQueryNumber } from '../../common/utils/query-number.util.js';
import { MAX_SUBJECT_ID, toIdList } from '../../common/utils/parse-ids.util.js';
import {
  EXAM_MAX_SUBJECT_FILTER,
  MAX_EXAM_QUESTION_COUNT,
  MIN_EXAM_QUESTION_COUNT,
} from '../../common/constants/exam.constants.js';

/**
 * `POST /exam-attempts/start?categories=1&subjects=3,5&count=30`.
 *
 * Exactly one category: the exam rule (ticket size, pass mark) is per category, and the pool
 * check needs it. Without one, a subject-only ticket could be shorter than the default pass mark
 * and impossible to pass (audit A10). The frontend always sends one.
 */
export class StartAttemptQueryDto {
  @Transform(toIdList)
  @IsArray({ message: 'categories is required (one license category 0-9)' })
  @ArrayMinSize(1)
  @ArrayMaxSize(1)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(9, { each: true })
  categories!: number[];

  @Transform(toIdList)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EXAM_MAX_SUBJECT_FILTER)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(MAX_SUBJECT_ID, { each: true })
  subjects?: number[];

  /** Ticket size override. Omit to use the category's official rule. */
  @OptionalQueryNumber()
  @IsOptional()
  @IsInt()
  @Min(MIN_EXAM_QUESTION_COUNT)
  @Max(MAX_EXAM_QUESTION_COUNT)
  count?: number;
}
