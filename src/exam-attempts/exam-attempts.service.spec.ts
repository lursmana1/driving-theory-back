import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { getEntityManagerToken, getRepositoryToken } from '@nestjs/typeorm';
import { ExamAttemptsService } from './exam-attempts.service';
import { ExamAttempt } from './entities/exam-attempt.entity';
import { QuestionSelectionService } from './question-selection/question-selection.service';
import { AttemptQueryService } from './attempt-query.service';
import { SUBMIT_ANSWER_SQL } from './submit-answer.query';
import { FINISH_ATTEMPT_SQL } from './finish-attempt.query';

const HALF_HOUR_MS = 30 * 60 * 1000;

/** An open attempt started `startedMinutesAgo` ago, with a 30-minute window. */
function openAttempt(overrides: Partial<ExamAttempt> = {}): ExamAttempt {
  const createdAt = new Date(Date.now() - 5 * 60 * 1000);
  return {
    id: 1,
    userId: 7,
    lang: 'ka',
    questionIds: [10, 11],
    answers: [],
    createdAt,
    endDate: new Date(createdAt.getTime() + HALF_HOUR_MS),
    completedAt: null,
    passed: null,
    durationSeconds: null,
    minCorrectToPass: 2,
    categories: [1],
    subjects: [],
    ...overrides,
  } as unknown as ExamAttempt;
}

describe('ExamAttemptsService', () => {
  let service: ExamAttemptsService;
  let attemptRepo: { update: jest.Mock; save: jest.Mock; create: jest.Mock };
  let manager: { query: jest.Mock };
  let queries: {
    findAttemptForUser: jest.Mock;
    findQuestionsByIds: jest.Mock;
  };
  let module: TestingModule;

  beforeEach(async () => {
    attemptRepo = {
      update: jest.fn().mockResolvedValue(undefined),
      save: jest.fn((e: unknown) =>
        Promise.resolve({ id: 1, ...(e as object) }),
      ),
      create: jest.fn((e: unknown) => e),
    };
    manager = { query: jest.fn() };
    queries = {
      findAttemptForUser: jest.fn(),
      findQuestionsByIds: jest.fn().mockResolvedValue([]),
    };

    module = await Test.createTestingModule({
      providers: [
        ExamAttemptsService,
        { provide: getRepositoryToken(ExamAttempt), useValue: attemptRepo },
        { provide: getEntityManagerToken(), useValue: manager },
        {
          provide: QuestionSelectionService,
          useValue: { selectQuestions: jest.fn() },
        },
        { provide: AttemptQueryService, useValue: queries },
      ],
    }).compile();

    service = module.get(ExamAttemptsService);
  });

  describe('startAttempt', () => {
    it('returns createdAt, endDate, and duration so the client can time the exam', async () => {
      const selection = module.get<{ selectQuestions: jest.Mock }>(
        QuestionSelectionService,
      );
      selection.selectQuestions.mockResolvedValue([10]);
      const before = Date.now();

      const result = await service.startAttempt(7, { lang: 'ka', count: 30 });

      expect(result.createdAt).toBeInstanceOf(Date);
      expect(result.endDate).toBeInstanceOf(Date);
      expect(result.durationMinutes).toBe(30);
      expect(result.endDate.getTime() - result.createdAt.getTime()).toBe(
        HALF_HOUR_MS,
      );
      expect(result.createdAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
      expect(queries.findQuestionsByIds).toHaveBeenCalledWith([10], 'ka');
    });
  });

  describe('submitAnswer', () => {
    it.each([[true], [false]])(
      'returns the grade from the single Postgres statement (%s)',
      async (expected) => {
        manager.query.mockResolvedValue([{ status: 'ok', correct: expected }]);

        await expect(service.submitAnswer(7, 1, 10, 'b')).resolves.toEqual({
          correct: expected,
        });
        expect(manager.query).toHaveBeenCalledTimes(1);
        expect(manager.query).toHaveBeenCalledWith(
          SUBMIT_ANSWER_SQL,
          expect.any(Array),
        );
        expect(queries.findAttemptForUser).not.toHaveBeenCalled();
      },
    );

    it('rejects a second answer to the same question', async () => {
      manager.query.mockResolvedValue([{ status: 'already_answered' }]);

      await expect(service.submitAnswer(7, 1, 10, 'b')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('rejects a question that is not on the ticket', async () => {
      manager.query.mockResolvedValue([{ status: 'not_in_ticket' }]);

      await expect(service.submitAnswer(7, 1, 10, 'b')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('rejects answers submitted after the deadline', async () => {
      manager.query.mockResolvedValue([{ status: 'expired' }]);

      await expect(service.submitAnswer(7, 1, 10, 'b')).rejects.toThrow(
        new BadRequestException('Attempt expired'),
      );
      expect(attemptRepo.update).not.toHaveBeenCalled();
    });

    it('rejects a missing question', async () => {
      manager.query.mockResolvedValue([{ status: 'question_not_found' }]);

      await expect(service.submitAnswer(7, 1, 10, 'b')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('rejects a missing attempt', async () => {
      manager.query.mockResolvedValue([{ status: 'not_found' }]);

      await expect(service.submitAnswer(7, 1, 10, 'b')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('rejects answers on an already completed attempt', async () => {
      manager.query.mockResolvedValue([{ status: 'already_completed' }]);

      await expect(service.submitAnswer(7, 1, 10, 'b')).rejects.toThrow(
        new BadRequestException('Attempt already completed'),
      );
    });
  });

  describe('finishAttempt', () => {
    /** The row FINISH_ATTEMPT_SQL returns when it settled the attempt. */
    const settledRow = (passed: boolean, durationSeconds = 300) => ({
      completedAt: new Date(),
      passed,
      durationSeconds,
    });
    const finishParams = (): unknown[] =>
      (manager.query.mock.calls as unknown[][])[0][1] as unknown[];

    it('settles in one conditional statement scoped to the user', async () => {
      queries.findAttemptForUser.mockResolvedValue(openAttempt());
      manager.query.mockResolvedValue([settledRow(true)]);

      await expect(service.finishAttempt(7, 1)).resolves.toMatchObject({
        passed: true,
        durationSeconds: 300,
      });
      expect(manager.query).toHaveBeenCalledWith(
        FINISH_ATTEMPT_SQL,
        expect.any(Array),
      );
      const [attemptId, userId] = finishParams();
      expect([attemptId, userId]).toEqual([1, 7]);
      expect(attemptRepo.update).not.toHaveBeenCalled();
    });

    it('passes the frozen threshold to the statement', async () => {
      queries.findAttemptForUser.mockResolvedValue(
        openAttempt({ minCorrectToPass: 2 }),
      );
      manager.query.mockResolvedValue([settledRow(false)]);

      await expect(service.finishAttempt(7, 1)).resolves.toMatchObject({
        passed: false,
      });
      expect(finishParams()[4]).toBe(2);
    });

    it('falls back to category rules when no threshold was frozen', async () => {
      // Category 1 (B) requires 25 of 30 correct.
      queries.findAttemptForUser.mockResolvedValue(
        openAttempt({
          minCorrectToPass: null,
          categories: [1],
          questionIds: Array.from({ length: 30 }, (_, i) => i + 1),
        }),
      );
      manager.query.mockResolvedValue([settledRow(true)]);

      await service.finishAttempt(7, 1);
      expect(finishParams()[4]).toBe(25);
    });

    it('grades an expired attempt as of its deadline, not the request time', async () => {
      const createdAt = new Date(Date.now() - 3 * HALF_HOUR_MS);
      const endDate = new Date(createdAt.getTime() + HALF_HOUR_MS);
      queries.findAttemptForUser.mockResolvedValue(
        openAttempt({ createdAt, endDate }),
      );
      manager.query.mockResolvedValue([settledRow(false)]);

      await service.finishAttempt(7, 1);

      const [, , completedAt, durationSeconds] = finishParams();
      expect(completedAt).toEqual(endDate);
      expect(durationSeconds).toBe(HALF_HOUR_MS / 1000);
    });

    it('reports the stored result when the last answer settled it first', async () => {
      const completedAt = new Date();
      queries.findAttemptForUser
        .mockResolvedValueOnce(openAttempt())
        .mockResolvedValueOnce(
          openAttempt({ completedAt, passed: true, durationSeconds: 120 }),
        );
      // The conditional update matched nothing: someone else completed it.
      manager.query.mockResolvedValue([]);

      await expect(service.finishAttempt(7, 1)).resolves.toMatchObject({
        completedAt,
        passed: true,
      });
      expect(queries.findAttemptForUser).toHaveBeenCalledTimes(2);
    });

    it('is idempotent once the attempt is already completed', async () => {
      const completedAt = new Date();
      queries.findAttemptForUser.mockResolvedValue(
        openAttempt({ completedAt, passed: true, durationSeconds: 120 }),
      );

      await expect(service.finishAttempt(7, 1)).resolves.toMatchObject({
        completedAt,
        passed: true,
      });
      expect(manager.query).not.toHaveBeenCalled();
    });
  });
});
