import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { StudyPlanProgress } from '../study-plans.types';

/**
 * A study plan the user left: copied from `study_plans` when they picked a
 * different plan or reset it (only plans with some progress). Written by
 * the same statement as the change (`saved-plans.sql.ts`), read by
 * GET /study-plans/history.
 *
 * Schema in production: `npm run db:ensure-study-plans`.
 */
@Entity('study_plan_history')
@Index('idx_study_plan_history_user', ['userId', 'endedAt'])
export class StudyPlanHistory {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'pk_study_plan_history' })
  id: number;

  @Column({ type: 'int' })
  userId: number;

  @Column({ type: 'smallint' })
  categoryId: number;

  @Column({ type: 'smallint' })
  dayCount: number;

  @Column({ type: 'date' })
  startDay: string;

  @Column({ type: 'date', nullable: true })
  examDay: string | null;

  @Column({ type: 'jsonb' })
  progress: StudyPlanProgress;

  /** When the plan was first saved (`study_plans.createdAt`). */
  @Column({ type: 'timestamptz' })
  startedAt: Date;

  /** When it was replaced or reset. */
  @Column({ type: 'timestamptz' })
  endedAt: Date;
}
