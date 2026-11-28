import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { BlogsModule } from './blogs/blogs.module';
import { CategoriesModule } from './categories/categories.module';
import { ExamAttemptsModule } from './exam-attempts/exam-attempts.module';
import { LeaderboardModule } from './leaderboard/leaderboard.module';
import { QuestionsModule } from './questions/questions.module';
import { UploadsModule } from './uploads/uploads.module';
import { UsersModule } from './users/users.module';
import { UserStatsModule } from './user-stats/user-stats.module';
import { QuestionSyncModule } from './question-sync/question-sync.module';
import { PracticeAnswersModule } from './practice-answers/practice-answers.module';
import { MistakeTrainerModule } from './mistake-trainer/mistake-trainer.module';
import { StudyPlansModule } from './study-plans/study-plans.module';
import { buildTypeOrmOptions } from './config/typeorm.config';
import { validateEnv } from './config/env.validation';
import { SsrThrottlerGuard } from './common/guards/ssr-throttler.guard';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // Baseline ceiling for every route; auth routes tighten this with @Throttle.
    // The frontend server's own GET calls skip it (SsrThrottlerGuard, SSR_API_KEY).
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => buildTypeOrmOptions(config),
      inject: [ConfigService],
    }),
    AuthModule,
    BlogsModule,
    CategoriesModule,
    ExamAttemptsModule,
    PracticeAnswersModule,
    MistakeTrainerModule,
    StudyPlansModule,
    LeaderboardModule,
    QuestionsModule,
    UploadsModule,
    UsersModule,
    UserStatsModule,
    QuestionSyncModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: SsrThrottlerGuard }],
})
export class AppModule {}
