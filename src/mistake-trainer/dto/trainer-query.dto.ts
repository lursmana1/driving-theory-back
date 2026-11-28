import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { OptionalQueryNumber } from '../../common/utils/query-number.util.js';
import { MAX_SUBJECT_ID, toIdList } from '../../common/utils/parse-ids.util.js';
import {
  TRAINER_MAX_SUBJECT_FILTER,
  TRAINER_SESSION_MAX_LIMIT,
} from '../../common/constants/question-progress.constants.js';

export class TrainerSummaryQueryDto {
  /** License category 0–9. Required: `?category=` is a 400, not AM. */
  @OptionalQueryNumber()
  @IsInt()
  @Min(0)
  @Max(9)
  category!: number;
}

export class TrainerSessionQueryDto extends TrainerSummaryQueryDto {
  @Transform(toIdList)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TRAINER_MAX_SUBJECT_FILTER)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(MAX_SUBJECT_ID, { each: true })
  subjects?: number[];

  @OptionalQueryNumber()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(TRAINER_SESSION_MAX_LIMIT)
  limit?: number;
}
