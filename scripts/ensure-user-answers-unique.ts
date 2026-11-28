/**
 * Adds uq_user_answers_attempt_question (W3). Idempotent; refuses while duplicates exist.
 * The SQL lives in scripts/sql/10-user-answers-unique.sql (run that in the Coolify psql terminal
 * for production).
 *
 *   npx ts-node -r tsconfig-paths/register scripts/ensure-user-answers-unique.ts
 */
import 'dotenv/config';
import { readFileSync } from 'fs';
import path from 'path';
import { describePgTarget, initPg } from './lib/pg-data-source';

const SQL_FILE = path.join(__dirname, 'sql', '10-user-answers-unique.sql');

async function main() {
  console.log(`Target database: ${describePgTarget()}`);
  const ds = await initPg([]);
  try {
    const dupes = await ds.query<{ pairs: string }[]>(
      `SELECT COUNT(*)::text AS pairs FROM (
         SELECT 1 FROM user_answers
         GROUP BY "attemptId", "questionId" HAVING COUNT(*) > 1
       ) d`,
    );
    console.log(`Duplicate (attemptId, questionId) pairs: ${dupes[0].pairs}`);
    await ds.query(readFileSync(SQL_FILE, 'utf8'));
    console.log('uq_user_answers_attempt_question ready');
  } finally {
    await ds.destroy();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
