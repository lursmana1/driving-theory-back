import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { STUDY_PLAN_HISTORY_LIMIT } from '../common/constants/study-plan.constants.js';
import { parsePgInt } from '../common/utils/pg-row.util.js';
import { StudyPlan } from './entities/study-plan.entity.js';
import { StudyPlanHistory } from './entities/study-plan-history.entity.js';
import { parsePlanProgress } from './progress.util.js';
import { DELETE_PLAN_SQL, planWriteQuery } from './saved-plans.sql.js';
import { isStudyDay } from './schedule/plan-length.util.js';
import type { SavePlanDto } from './dto/save-plan.dto.js';
import type {
  SavedStudyPlanView,
  StudyPlanHistoryView,
  StudyPlanProgress,
} from './study-plans.types.js';

/** Progress fields added after the first clients (sent by newer ones only). */
const UNSENT_FIELDS = ['shift', 'dayHashes', 'completed'] as const;

type PlanFields = Pick<
  StudyPlan,
  | 'categoryId'
  | 'dayCount'
  | 'startDay'
  | 'examDay'
  | 'progress'
  | 'revision'
  | 'updatedAt'
>;

type RevisionRow = { revision: number | string };

function toView(row: PlanFields): SavedStudyPlanView {
  return {
    categoryId: row.categoryId,
    dayCount: row.dayCount,
    startDay: row.startDay,
    examDay: row.examDay,
    done: row.progress?.done ?? {},
    tests: row.progress?.tests ?? {},
    mistakes: row.progress?.mistakes ?? {},
    shift: row.progress?.shift ?? 0,
    dayHashes: row.progress?.dayHashes ?? {},
    completed: row.progress?.completed ?? {},
    revision: row.revision,
    updatedAt: row.updatedAt,
  };
}

function toHistoryView(row: StudyPlanHistory): StudyPlanHistoryView {
  const done = row.progress?.done ?? {};
  return {
    categoryId: row.categoryId,
    dayCount: row.dayCount,
    startDay: row.startDay,
    examDay: row.examDay,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    daysActive: Object.values(done).filter((s) => Object.keys(s).length > 0)
      .length,
    daysCompleted: Object.keys(row.progress?.completed ?? {}).length,
  };
}

/**
 * Signed-in users' saved plan (MVP: one per user, the client owns the
 * progress and sends the whole plan). Every query is keyed by the caller's
 * own userId from the JWT.
 */
@Injectable()
export class SavedPlansService {
  constructor(
    @InjectRepository(StudyPlan)
    private readonly plans: Repository<StudyPlan>,
    @InjectRepository(StudyPlanHistory)
    private readonly history: Repository<StudyPlanHistory>,
  ) {}

  async getMine(userId: number): Promise<SavedStudyPlanView> {
    const row = await this.plans.findOne({ where: { userId } });
    if (!row) throw new NotFoundException('No study plan');
    return toView(row);
  }

  /**
   * One atomic statement. With `baseRevision` the write happens only on the
   * version the client read; otherwise 409 carrying the current plan (null
   * when it was deleted), so the client can re-apply its changes on top
   * without another GET. Without it: create or replace, last write wins.
   */
  async saveMine(
    userId: number,
    dto: SavePlanDto,
  ): Promise<SavedStudyPlanView> {
    if (!isStudyDay(dto.startDay)) {
      throw new BadRequestException('startDay is not a valid date');
    }
    const examDay = dto.examDay ?? null;
    if (examDay && !isStudyDay(examDay)) {
      throw new BadRequestException('examDay is not a valid date');
    }
    const parsed = parsePlanProgress(dto, dto.dayCount);
    if (!parsed) throw new BadRequestException('Invalid plan progress');
    const progress = await this.keepUnsentFields(userId, dto, parsed);

    const updatedAt = new Date();
    const { sql, params } = planWriteQuery(
      {
        userId,
        categoryId: dto.categoryId,
        dayCount: dto.dayCount,
        startDay: dto.startDay,
        examDay,
        progress,
        updatedAt,
      },
      dto.baseRevision,
    );
    const rows = await this.plans.query<RevisionRow[]>(sql, params);
    if (rows.length === 0) {
      const current = await this.plans.findOne({ where: { userId } });
      throw new ConflictException({
        message: 'Study plan changed',
        plan: current ? toView(current) : null,
      });
    }
    return toView({
      categoryId: dto.categoryId,
      dayCount: dto.dayCount,
      startDay: dto.startDay,
      examDay,
      progress,
      revision: parsePgInt(rows[0].revision),
      updatedAt,
    });
  }

  /**
   * Tabs opened before `shift` / `dayHashes` / `completed` existed save the
   * whole plan without them. For the same plan (category, length, start
   * day) the stored values are kept instead of being wiped; a different
   * plan starts without them. Clients that know the fields always send them.
   * With `baseRevision` the write fails (409) if the row changed after this
   * read, so a stale read can't be written back.
   */
  private async keepUnsentFields(
    userId: number,
    dto: SavePlanDto,
    progress: StudyPlanProgress,
  ): Promise<StudyPlanProgress> {
    const unsent = UNSENT_FIELDS.filter((field) => dto[field] === undefined);
    if (unsent.length === 0) return progress;
    const current = await this.plans.findOne({ where: { userId } });
    if (
      !current ||
      current.categoryId !== dto.categoryId ||
      current.dayCount !== dto.dayCount ||
      current.startDay !== dto.startDay
    ) {
      return progress;
    }
    const kept: StudyPlanProgress = { ...progress };
    for (const field of unsent) {
      const stored = current.progress?.[field];
      if (stored !== undefined) Object.assign(kept, { [field]: stored });
    }
    return kept;
  }

  /** Removes the plan; one with progress is kept in the history. */
  async deleteMine(userId: number): Promise<void> {
    await this.plans.query(DELETE_PLAN_SQL, [userId, new Date()]);
  }

  /** Plans the caller left, newest first. */
  async listHistory(userId: number): Promise<StudyPlanHistoryView[]> {
    const rows = await this.history.find({
      where: { userId },
      order: { endedAt: 'DESC' },
      take: STUDY_PLAN_HISTORY_LIMIT,
    });
    return rows.map(toHistoryView);
  }
}
