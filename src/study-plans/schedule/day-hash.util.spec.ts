import { dayHash } from './day-hash.util';
import type { PlanDay } from '../study-plans.types';

const day = (over: Partial<PlanDay> = {}): PlanDay => ({
  index: 0,
  date: '2026-11-25',
  kind: 'learn',
  lessons: [
    {
      id: '3-1',
      subjectId: 3,
      part: 1,
      parts: 2,
      questionIds: [10, 11],
      carryIds: [],
      restIds: [],
      cardIds: ['sign-1.1'],
    },
  ],
  carryIds: [],
  optionalIds: [],
  newQuestions: 2,
  steps: [{ kind: 'learn', lessonId: '3-1', questionCount: 2, cardCount: 1 }],
  minutes: 10,
  ...over,
});

describe('dayHash', () => {
  it('is 12 hex characters and stable', () => {
    expect(dayHash(day(), 1)).toMatch(/^[0-9a-f]{12}$/);
    expect(dayHash(day(), 1)).toBe(dayHash(day(), 1));
  });

  it('ignores the date', () => {
    expect(dayHash(day({ date: '2026-12-01' }), 1)).toBe(dayHash(day(), 1));
  });

  it('changes with the tickets, the steps or the seed', () => {
    const base = dayHash(day(), 1);
    const otherTickets = day();
    otherTickets.lessons[0].questionIds = [10, 12];
    expect(dayHash(otherTickets, 1)).not.toBe(base);
    expect(
      dayHash(day({ steps: [{ kind: 'test', questionCount: 2 }] }), 1),
    ).not.toBe(base);
    expect(dayHash(day(), 2)).not.toBe(base);
  });
});
