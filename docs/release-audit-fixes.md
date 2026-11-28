# Release plan: backend audit fixes (branch `fix/audit-2026-11`)

Prepared 2026-11-29.

## Status: SHIPPED (2026-11-29)

- **Deployed:** `main` = `430aad2` (merge of 5 commits) pushed on 2026-11-29; Coolify deployed it, live from
  20:53 UTC on 2026-11-28 (00:53 Tbilisi).
- **Before the push:**
  - a Coolify backup from 20:26 UTC (3.07 MB, nothing changed in between);
  - a local `docker build` of the image: OK; it boots to env validation, runs as `app`, and `bcrypt` loads.
- **Prod smoke test (public routes):**
  - `rules`, `categories`, `questions/:id`, `study-plans/preview`, `health` and `prava.ge`: 200.
  - `leaderboard`: 401. `question-sync`: 404 (new version). `auth/me` and `exam-attempts/start` signed out: 401.
- **Signed in (owner's browser):** the profile, streak, stats and study plan load. Real users' exam answers
  kept arriving after the deploy.
- **Step 7 done:** `uq_user_answers_attempt_question` added on prod (NOTICE "added"; 26 649 answers).
- **API runtime log:** no `ERROR` lines since the start.
- **Not done by me:** a full signed-in exam on prod, and a Google login. Do the step 5 checks once as a normal
  user.
- **Step 8 (branch cleanup):** still open. `fix/audit-2026-11` is pushed and merged; delete it after a quiet
  day.

What changed and why: `docs/audit-2026-11-28.md` (sections "Done on fix/audit-2026-11"
and "Second batch").

## State when this was written

- Branch `fix/audit-2026-11` from `main` = `c9c43de` (= `origin/main`, what prod runs). All changes are
  **uncommitted** on the branch.
- `dev` (local and remote) stopped at 2026-10-20 and is 34 commits behind `main`; it is not used. Releases go
  feature branch → `main` → Coolify deploys `main`.
- Checked on the branch:
  - `tsc` (src and the changed scripts) and `eslint`: clean.
  - `jest`: 59 suites, 508 tests pass.
  - The branch build was run on port 3100 against the local DB, with real requests:
    - exam start (valid and invalid inputs),
    - answer, finish and auto-complete, both pass and fail,
    - answer after finish,
    - leaderboard (401/403), question-sync (404), the `SameSite=Lax` cookie,
    - trainer, `/auth/me`.
  - SQL for finish/submit and `sql/10` was run against local Postgres in rolled-back transactions.
  - An independent review of the diff; its findings were fixed. See "Review findings" in the audit doc.
- Not checked:
  - a real Google login,
  - a production browser,
  - a Docker build,
  - the CSV import / seed / clear scripts with real writes.

## Does the frontend need changes? No

Checked in `prava` (`main` = `fed57c4`):

| Backend change | Frontend use | Result |
|---|---|---|
| `POST /exam-attempts/start` needs one category 0–9, subjects ≤ 50 ints | `fetchExamClient` always sends `categories=String(categoryId)`. `categoryId` comes from `resolveCategoryId`, which falls back to a valid id. Subjects come from `SubjectPicker` (selected ids of one category, ≤ 32) or are absent. | Works. Only a hand-edited URL like `/exam?subjects=abc` now gets an error screen instead of a full exam. |
| `finish` response | `FinishExamResponse = { completedAt, passed, durationSeconds }` | Same shape. |
| Cookie `SameSite=Lax` | Browser calls `api.prava.ge` from `prava.ge` (same site); Google login is a top-level link; logout is a same-site POST; SSR never sees the API cookie (it is host-only on `api.prava.ge`) | Works. |
| `GET /leaderboard` admin-only | Not called anywhere (only a sitemap exclusion) | No effect. |
| `POST /question-sync` removed | Not called | No effect. |
| `SSR_API_KEY` read via ConfigService | Same header (`x-ssr-key`), same env var | No effect. |

## Env vars and schema

- **No new env var.** `SSR_API_KEY` is already set in Coolify; it is only read differently.
- **No schema change is required for the deploy.** The code works with or without the W3 constraint.
  `scripts/sql/10-user-answers-unique.sql` is a separate, optional step after the deploy (step 7).
  - Prod was checked on 2026-11-29: 0 duplicates, constraint absent.
- The entity changes (`password`, `answer_3`, `answer_4` typed `| null`) are TypeScript only. The column types
  are unchanged.

## Steps

1. **Review and commit on the branch** (owner). Read `git diff`, then commit on `fix/audit-2026-11`. Suggested
   split:
   - (a) exams: A2, A3, start DTO, `sql/10`;
   - (b) auth/users: A1, A8, A9, cookie, leaderboard;
   - (c) question-sync and scripts: A6, A7, A16, W12;
   - (d) dependencies: A11;
   - (e) docs.

   One commit is fine too.
2. **Re-run the checks** on the committed branch:
   `npx tsc -p tsconfig.build.json --noEmit`, `npx eslint "src/**/*.ts"`, `npm test`.
3. **Back up the prod database** (Coolify → PostgreSQL → Backups → backup now).
4. **Merge and deploy:** `git checkout main && git merge --no-ff fix/audit-2026-11 && git push origin main`.
   Coolify deploys `main`. Watch the build log. `npm ci` uses the updated lockfile.
5. **Smoke test on prod** (5 minutes, signed in as a normal user in a normal browser):
   1. Log in with email/password and reload. You are still signed in. In DevTools → Application → Cookies,
      `access_token` on `api.prava.ge` shows `SameSite=Lax`.
   2. Log out, then log in with Google. You are signed in.
   3. Start an exam from the subject picker. 30 questions (B), no question twice. Answer a few, finish. The
      result screen shows pass/fail and the time.
   4. Start an exam from a study-plan "exam" step. It loads.
   5. Mistake trainer: open a session, answer one question.
   6. `https://api.prava.ge/leaderboard` gives 401 (signed out). `POST https://api.prava.ge/question-sync`
      gives 404.
   7. Profile page loads the stats.
6. **Watch the API logs for a day** (Coolify → API → Logs):
   - `POST /exam-attempts/start` returning **400** for real users means a frontend path I missed. Send me the
     URL.
   - Any **500**.
   - A few 409s on answers or study plans are normal.
7. **Optional, any time after step 5: add the W3 constraint.** In the Coolify Postgres terminal, paste
   `scripts/sql/10-user-answers-unique.sql` into `psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"`. Expect
   `NOTICE: uq_user_answers_attempt_question added`. It is safe to run twice. It refuses, and changes nothing,
   if duplicates appeared since 2026-11-29.
8. **Housekeeping after a good day:**
   - Delete the `fix/audit-2026-11` branch.
   - Decide whether to delete the stale `dev` branch or reset it to `main`. The rules mention `dev` as a
     staging step, but nothing deploys it.

## If something goes wrong

- **API problem:** in Coolify, redeploy the previous deployment (`c9c43de`). There was no schema change, so
  the old API runs as before.
- **The W3 constraint causes trouble** (it shouldn't):
  `ALTER TABLE user_answers DROP CONSTRAINT uq_user_answers_attempt_question;`
- **What a rollback cannot undo:**
  - A user who signed in with Google for the first time after the deploy, on an account that had a password,
    no longer has that password. They can still log in with Google, and set a password with "forgot password"
    once reset email works.
  - Sessions signed out by that, or by an admin password change, stay signed out.
- **Frontend:** no frontend deploy is part of this release.

## Behaviour changes to know about

- **Google link:** an account that had a password and links Google for the first time loses the password,
  and its other sessions are signed out (A1, chosen by the owner). Reset email is still waiting for the Resend
  DNS, so until then those users log in with Google only.
- **Admin password change:** `PATCH /users/:id` with a new password signs that user out everywhere, including
  an admin changing their own password.
- **Exam start:** now returns 400 for a missing, empty or multiple category, a category outside 0–9, a
  non-numeric subject id, or more than 50 subjects.
- **`npm run db:clear-exam-attempts`:** previews by default. It needs a target (`--email`, `--userId` or
  `--all-users`) and `--yes` to delete.
- **`npm run import:questions`:** previews by default and needs `--yes`. An empty cell never clears a value.
  A row without question text only updates an existing row.

---

# Next version: step-by-step plan

Order: make releases safe first, then finish the audit leftovers, then features from `docs/roadmap.md`. Each
step is its own branch and release, following the same steps as above.

## Step 1: CI
One GitHub Actions workflow on every push and PR: `npm ci`, `tsc -p tsconfig.build.json --noEmit`, `eslint`,
`jest`. Add a `tsc` pass over `scripts/` (they are outside every check today). About half a day.

## Step 2: Tests that run the SQL
A jest project that starts a disposable Postgres (Docker or `pg-mem` is not enough; use real Postgres 18) and
runs the core statements: `SUBMIT_ANSWER_SQL`, `FINISH_ATTEMPT_SQL`, `RECORD_PRACTICE_SQL`, the
`question_progress` upsert and the study-plan save/409. Today these are only pinned as text. The finish bug
found in this release (TypeORM `[rows, count]`) is exactly what this would catch. Wire it into CI.

## Step 3: Migrations
Move from `scripts/ensure-*.ts` + `scripts/sql/NN-*.sql` to TypeORM migrations:
- a baseline migration of today's prod schema,
- a `migrations` table recording what has run,
- `npm run migration:run` as a deploy step.

Prod indexes were checked on 2026-11-29: the 6 script-only indexes are missing there. Decide per index in the
baseline: drop the GIN ones, which the `= ANY` queries can't use, and the duplicate PKs; keep or add the
rest. Must land before any new table (bookmarks, below).

## Step 4: Remaining audit items (one branch, small fixes)
- **W5:** read the role from the DB row in `jwt.strategy.ts` `validate` (it already loads `tokenVersion`).
- **W6:** OAuth `state` for Google login.
- **W9:** uploads: drop SVG, check magic bytes, derive the extension from the type.
- **Blogs:** DTO with length limits; delete replaced/removed images from S3.
- **A14:** `@Throttle` on `PUT/DELETE /study-plans/me`, cap `study_plan_history` per user.
- **A19:** bounded DTOs for `GET /questions`, `GET /exam-attempts/rules`, `user-stats ?category=`.
- **A21:** `@MaxLength` on name/surname/email/password in register and user DTOs (list the new 400s first).
- **`main.ts`:** `/health` checks the DB; `enableShutdownHooks()`; a blocked CORS origin returns 403, not 500.
- **Scripts:** dry run + `--yes` + target print for the rest (A32 list in the audit); one connection factory
  (`scripts/lib/pg-data-source.ts`) for all.
- **Docs:** delete or mark the stale ones:
  - `study-plan-roadmap.md` (routes that don't exist),
  - `DEPLOY-RENDER.md` and the Render/Neon parts of `DEPLOY_NOTES.md` and `.env.example`,
  - the untracked `deploy-study-plan-sync.md`.

## Step 5: Study plan Phase 3
Detect schedule changes (`docs/study-plan-update-plan.md`). It must ship before any change to plan content:
card reseed, question sync, builder constants. Include the day-hash note (A29): the hash leaves out the day
exam's "older" pool.

## Step 6: Features (roadmap §2, in order)
1. Bookmarks / review-later + flag during an exam (needs Step 3 for the table).
2. Quick test (10 questions, no timer) as a mode on exam start.
3. Unfinished-exam banner: `GET /exam-attempts/active`.
4. Readiness gate before "book exam" (mostly frontend).

## Parked (decide when they come up)
- **Leaderboard (A13):** if it enters the product plan, decide what the public may see, count distinct
  questions or finished exams, cache it, add an index on `user_answers."createdAt"`, and exclude archived
  questions.
- **Question sync:** if it is needed again, fix the script's ts-node loading (`.js` imports) and cap Gemini's
  retry delay (A15) first.
