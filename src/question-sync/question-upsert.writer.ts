import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Question } from '../questions/entities/question.entity';
import { isPlaceholderExplanation } from './sync-prompt.builder.js';
import type { GeminiResponse, QuestionRow } from './question-sync.types.js';

/** Persists one Gemini result across the ka/ru/en rows of a question. */
@Injectable()
export class QuestionUpsertWriter {
  constructor(
    @InjectRepository(Question)
    private readonly questionRepo: Repository<Question>,
  ) {}

  /** All three rows or none: a failure must not leave a half-synced question. */
  async writeTranslations(
    id: number,
    ka: QuestionRow,
    result: GeminiResponse,
  ): Promise<void> {
    await this.questionRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(Question);
      await this.updateGeorgian(repo, id, ka, result);
      await this.upsertTranslation(repo, id, ka, 'ru', result);
      await this.upsertTranslation(repo, id, ka, 'en', result);
    });
  }

  /** Keeps a real Georgian legal explanation; only fills placeholders. */
  private async updateGeorgian(
    repo: Repository<Question>,
    id: number,
    ka: QuestionRow,
    result: GeminiResponse,
  ): Promise<void> {
    const update: Record<string, string> = { ai_tutor: result.ka_tutor };
    if (
      isPlaceholderExplanation(ka.question_explained) &&
      result.ka_explained.trim() !== ''
    ) {
      update.question_explained = result.ka_explained;
    }
    await repo.update({ id, lang: 'ka' }, update);
  }

  private async upsertTranslation(
    repo: Repository<Question>,
    id: number,
    ka: QuestionRow,
    lang: 'ru' | 'en',
    result: GeminiResponse,
  ): Promise<void> {
    await repo.upsert(
      {
        id,
        lang,
        // Language-neutral fields always mirror the Georgian source row.
        correct_answer: ka.correct_answer || '',
        hasImg: ka.hasImg ?? 0,
        img: ka.img || '',
        subject: ka.subject ?? null,
        categories: ka.categories || [],
        // `audio` is left out on purpose: each language has its own recording
        // (audio/<lang>/...). An update keeps the row's file; a new row starts
        // without one and `sync:audio` records it.
        question: result[`${lang}_question`],
        answer_1: result[`${lang}_answer_1`],
        answer_2: result[`${lang}_answer_2`],
        // Never more options than the Georgian question has: Gemini sometimes
        // invents a 3rd/4th answer (fixed in bulk by sql/03-align-ru-en-with-ka).
        answer_3: mirrorOption(ka.answer_3, result[`${lang}_answer_3`]),
        answer_4: mirrorOption(ka.answer_4, result[`${lang}_answer_4`]),
        question_explained: result[`${lang}_explained`],
        ai_tutor: result[`${lang}_tutor`],
      },
      { conflictPaths: ['id', 'lang'] },
    );
  }
}

/** The translated option, or the Georgian row's blank when ka has no such option. */
export function mirrorOption(
  kaValue: string | null | undefined,
  translated: string,
): string | null {
  if (kaValue == null) return null;
  return kaValue.trim() === '' ? kaValue : translated;
}
