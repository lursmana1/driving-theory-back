import { Repository } from 'typeorm';
import { Question } from '../questions/entities/question.entity';
import { mirrorOption, QuestionUpsertWriter } from './question-upsert.writer';
import type { GeminiResponse, QuestionRow } from './question-sync.types';

const RESULT: GeminiResponse = {
  ka_explained: '',
  ru_question: 'ru q',
  en_question: 'en q',
  ru_answer_1: 'ru 1',
  ru_answer_2: 'ru 2',
  ru_answer_3: 'ru 3 invented',
  ru_answer_4: 'ru 4 invented',
  en_answer_1: 'en 1',
  en_answer_2: 'en 2',
  en_answer_3: 'en 3 invented',
  en_answer_4: 'en 4 invented',
  ru_explained: 'ru ex',
  en_explained: 'en ex',
  ka_tutor: 'ka tutor',
  ru_tutor: 'ru tutor',
  en_tutor: 'en tutor',
};

const KA: QuestionRow = {
  id: 42,
  lang: 'ka',
  question_explained: 'real explanation',
  correct_answer: '2',
  answer_1: 'a',
  answer_2: 'b',
  answer_3: '',
  answer_4: null as unknown as string,
  subject: 3,
  categories: [1],
  hasImg: 1,
  img: '42.jpg',
  audio: 'https://cdn/audio/ka/tutor_42.webm',
};

function setup(failOn?: 'en') {
  const inner = {
    update: jest.fn().mockResolvedValue(undefined),
    upsert: jest.fn((row: { lang: string }) =>
      row.lang === failOn
        ? Promise.reject(new Error('boom'))
        : Promise.resolve(undefined),
    ),
  };
  const manager = {
    transaction: jest.fn((work: (m: unknown) => Promise<void>) =>
      work({ getRepository: () => inner }),
    ),
  };
  const writer = new QuestionUpsertWriter({
    manager,
  } as unknown as Repository<Question>);
  return { writer, inner, manager };
}

describe('QuestionUpsertWriter', () => {
  it('writes ka, ru and en inside one transaction', async () => {
    const { writer, inner, manager } = setup();
    await writer.writeTranslations(42, KA, RESULT);

    expect(manager.transaction).toHaveBeenCalledTimes(1);
    expect(inner.update).toHaveBeenCalledWith(
      { id: 42, lang: 'ka' },
      { ai_tutor: 'ka tutor' },
    );
    expect(inner.upsert).toHaveBeenCalledTimes(2);
  });

  it('never copies the Georgian audio onto ru/en rows', async () => {
    const { writer, inner } = setup();
    await writer.writeTranslations(42, KA, RESULT);

    for (const [row] of inner.upsert.mock.calls as [
      Record<string, unknown>,
    ][]) {
      expect(row).not.toHaveProperty('audio');
    }
  });

  it('keeps the Georgian option count instead of invented answers', async () => {
    const { writer, inner } = setup();
    await writer.writeTranslations(42, KA, RESULT);

    const ru = (inner.upsert.mock.calls as [Record<string, unknown>][])[0][0];
    expect(ru).toMatchObject({
      lang: 'ru',
      answer_1: 'ru 1',
      answer_2: 'ru 2',
      answer_3: '',
      answer_4: null,
      correct_answer: '2',
      img: '42.jpg',
    });
  });

  it('propagates a failed write so the transaction rolls back', async () => {
    const { writer } = setup('en');
    await expect(writer.writeTranslations(42, KA, RESULT)).rejects.toThrow(
      'boom',
    );
  });
});

describe('mirrorOption', () => {
  it('uses the translation only where ka has a real option', () => {
    expect(mirrorOption('გზა', 'road')).toBe('road');
    expect(mirrorOption('', 'invented')).toBe('');
    expect(mirrorOption('  ', 'invented')).toBe('  ');
    expect(mirrorOption(null, 'invented')).toBeNull();
    expect(mirrorOption(undefined, 'invented')).toBeNull();
  });
});
