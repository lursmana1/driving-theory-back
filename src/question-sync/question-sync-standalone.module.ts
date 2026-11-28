import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Question } from '../questions/entities/question.entity';
import { QuestionSyncService } from './question-sync.service';
import { GeminiClient } from './gemini.client';
import { QuestionUpsertWriter } from './question-upsert.writer';
import { buildTypeOrmOptions } from '../config/typeorm.config';
import { ConfigService } from '@nestjs/config';

/**
 * The only way to run question sync. The admin route `POST /question-sync` was removed on
 * 2026-11-28 (unused; it trusted Gemini's retry delay inside an HTTP request, audit A15).
 * Note: `scripts/run-question-sync.ts` does not start under ts-node today (`.js` imports,
 * see known-weaknesses.mdc); fix that before the next sync.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => buildTypeOrmOptions(config),
      inject: [ConfigService],
    }),
    TypeOrmModule.forFeature([Question]),
  ],
  providers: [QuestionSyncService, GeminiClient, QuestionUpsertWriter],
  exports: [QuestionSyncService],
})
export class QuestionSyncStandaloneModule {}
