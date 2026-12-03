# Roadmap (backend)

Work top to bottom; do not start an item without an explicit ask. Each step gets its own branch from `main`
and its own release (pattern: `docs/release-audit-fixes.md`, "Steps").

Rules from `CLAUDE.md` apply to everything below: a guard on every new route, bounded DTOs, every user query
scoped by `req.user.userId`, no SQL interpolation, and an idempotent script for every schema change.

## Where we are (2026-11-29)

- **Audit fixes are live.** The 2026-11-28 audit fixes went to prod on 2026-11-29 (`main` = `430aad2`,
  deployed 20:53 UTC). The W3 constraint was applied on prod.
  - What was found: `docs/audit-2026-11-28.md`.
  - How it shipped: `docs/release-audit-fixes.md`.
  - Open bugs: `.cursor/rules/known-weaknesses.mdc`.
- **Already done:**
  - password reset (2026-11-04; email waits for the Resend DNS),
  - mistake trainer,
  - study plan with saved progress,
  - W3, W4 (leaderboard admin-only), W12, A1 (Google takeover).

## 1. Engineering groundwork (next)

1. [ ] **CI.** `.github/workflows/` is empty. One GitHub Actions workflow on every push and PR: `npm ci`,
       `tsc -p tsconfig.build.json --noEmit`, `eslint "src/**/*.ts"`, `jest`. Add a `tsc` pass over `scripts/`
       (they are outside every check today).
2. [ ] **Tests that run the SQL.** A jest project against a disposable Postgres 18 (Docker; `pg-mem` is not
       enough).
       - Statements to run: `SUBMIT_ANSWER_SQL`, `FINISH_ATTEMPT_SQL`, `RECORD_PRACTICE_SQL`, the
         `question_progress` upsert, and the study-plan save / 409.
       - Today these are only pinned as text. A real run would have caught the TypeORM `[rows, count]` finish
         bug found during the audit release.
       - Run it in CI.
3. [ ] **Migrations.** Move from `scripts/ensure-*.ts` + `scripts/sql/NN-*.sql` to TypeORM migrations:
       - a baseline of today's prod schema,
       - a `migrations` table recording what has run,
       - `migration:run` as a deploy step.

       Prod is missing the 6 script-only indexes from `ensure-user-stats-indexes.ts` (checked 2026-11-29).
       Decide per index in the baseline: drop the GIN ones (`= ANY` can't use them) and the duplicate PKs on
       `questions`/`categories`. Must land before any new table (bookmarks).

## 2. Remaining audit items (one branch of small fixes)

Details and evidence: `docs/audit-2026-11-28.md`.

- [x] **W5** (2026-12-03): read the role from the DB row in `jwt.strategy.ts` `validate` (it already loads `tokenVersion`).
- [x] **W6** (2026-12-03, cookie store): OAuth `state` for Google login.
- [x] **W9** (2026-12-03): uploads: drop SVG, check magic bytes, derive the extension from the validated type.
- [ ] **Blogs:** DTO with length limits; delete replaced and removed images from S3.
- [x] **A14** (2026-12-03): `study_plan_history` keeps the newest 30 per user. No extra throttle: it counts per IP, and
      classes share one.
- [ ] **A19:** bounded DTOs for `GET /questions`, `GET /exam-attempts/rules`, `user-stats ?category=`.
- [ ] **A21:** `@MaxLength` on name/surname/email/password in the register and user DTOs (list the new 400s
      first).
- [ ] **A20 (rest):** Google callback `failureRedirect` to the frontend; refuse a different existing
      `googleId`.
- [ ] **`main.ts`:** `/health` checks the DB; `enableShutdownHooks()`; a blocked CORS origin returns 403, not
      500.
- [ ] **Scripts (A32):** dry run + `--yes` + target print for the rest (`archive-outdated`,
      `backfill-exam-attempt-categories`, `fix-am-category-tags`, `backfill-audio-from-s3`, `sync-audio`,
      `sync-georgian`); one connection factory (`scripts/lib/pg-data-source.ts`) for all.
- [ ] **Docs cleanup:**
  - delete or mark `docs/study-plan-roadmap.md` (routes that don't exist) and `docs/DEPLOY-RENDER.md`;
  - remove the Render/Neon parts of `DEPLOY_NOTES.md` and `.env.example`;
  - delete the untracked, outdated `docs/deploy-study-plan-sync.md`.

## 3. Study plan Phase 3

- [ ] Detect schedule changes (`docs/study-plan-update-plan.md`). It must ship before any change to plan
      content (card reseed, question sync, schedule-builder constants or `daySessionSeed`).
- [ ] Day-hash note (audit A29): the hash leaves out the day exam's "older" pool.

## 4. Features

1. [ ] **Bookmarks / review-later drill + flag for review during an exam.** Small `bookmarks` table (user,
       question, created), routes scoped by `req.user.userId`. The drill reuses the mistake trainer's session
       start. Needs step 1.3 (migrations).
2. [ ] **Quick test.** 10 questions, no timer, as a mode on `POST /exam-attempts/start`.
3. [ ] **Unfinished-exam banner.** `GET /exam-attempts/active`.
4. [ ] **Readiness gate before "book exam".** The readiness score exists; mostly frontend.
5. [ ] **Later:** Daily 5 (email / Telegram), PWA / offline tickets, freemium / paywall, instructor (B2B)
       accounts.

## Parked (decide when they come up)

- **Leaderboard (A13):** admin-only now. If it enters the product plan, decide what the public may see, count
  distinct questions or finished exams, cache it, add an index on `user_answers."createdAt"`, and exclude
  archived questions.
- **Question sync:** no HTTP route since 2026-11-29. If it is needed again, fix the script's ts-node loading
  (`.js` imports) and cap Gemini's retry delay (A15) first.

Longer-term notes: `docs/future-plan.md`, `docs/study-plan.md`.
