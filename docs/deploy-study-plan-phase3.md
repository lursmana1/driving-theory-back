# Deploy checklist: study plan phase 3 (missed days, schedule changes, history)

Branch `feat/study-plan-missed-days` in both repos (backend `nneesstt`, frontend `prava`).
The order matters: the new API writes through a new table on every save.

## Steps (in this order)

1. **Back up the prod database** (Coolify backup).

2. **Create `study_plan_history` on prod.** Coolify → PostgreSQL resource → Terminal:
   ```
   wget -qO- https://raw.githubusercontent.com/lursmana1/nest/<branch-or-main>/scripts/sql/09-study-plan-history.sql | psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1
   ```
   Check: `SELECT count(*) FROM study_plan_history;` returns 0.
   **This must happen before step 3.** Every PUT and DELETE of `/study-plans/me` references this table. Without it,
   every plan save returns 500. It is idempotent (`IF NOT EXISTS`) and safe to run twice.

3. **Deploy the backend** (merge to `main`, Coolify deploys). Checks:
   - signed in, `GET /study-plans/me` has `shift`, `dayHashes`, `completed`;
   - `GET /study-plans/preview?category=1&days=14` has a 12-character `hash` on every day;
   - `GET /study-plans/history` returns `[]`.

4. **Deploy the frontend.** If it goes out before the backend, the old API drops `shift`, so "move the plan" is lost
   on reload.

5. **Smoke test on prava.ge:**
   - plan home and a day step;
   - the bell's plan row and the `/profile` plan card;
   - start a new plan, then check that the old one appears under „წინა გეგმები“;
   - answer a full tickets page and check the summary.

## Compatibility

- Tabs opened before the deploy save without `shift` / `dayHashes` / `completed`. For the same plan, the API keeps
  the stored values (`keepUnsentFields`), so an old tab can't wipe a move or the finished days.
- Old clients never send `baseRevision` 0 for a different plan, so the history archive (same statement as the write)
  works for them too.

## After

- API logs, `PUT /study-plans/me`: a few 409s are normal. Any 500 is not: check the table from step 2 first.
- Umami: `plan_moved`, `plan_day_reset`, `plan_day_done` by day.
