import 'dotenv/config';
import { describePgTarget, initPg } from './lib/pg-data-source';

/**
 * Wipe exam attempt history (and cascaded user_answers) for a clean stats slate.
 *
 * Dry run by default: prints the target database and what would be deleted. Deletes only
 * with `--yes`, typed by the operator (never baked into package.json).
 *
 * Usage:
 *   npx ts-node -r tsconfig-paths/register scripts/clear-exam-attempts.ts --email=you@example.com
 *   npx ts-node -r tsconfig-paths/register scripts/clear-exam-attempts.ts --userId=1 --yes
 *   npx ts-node -r tsconfig-paths/register scripts/clear-exam-attempts.ts --all-users --yes
 */
async function main() {
  const args = process.argv.slice(2);
  const yes = args.includes('--yes');
  const allUsers = args.includes('--all-users');
  const email = args
    .find((a) => a.startsWith('--email='))
    ?.slice('--email='.length)
    .trim();
  const userIdArg = args.find((a) => a.startsWith('--userId='));
  const userId = userIdArg
    ? Number(userIdArg.slice('--userId='.length))
    : undefined;

  if (userId != null && !(Number.isInteger(userId) && userId > 0)) {
    throw new Error(`--userId must be a positive integer, got "${userIdArg}"`);
  }
  if (!email && userId == null && !allUsers) {
    throw new Error(
      'Name a target: --email=..., --userId=..., or --all-users (every user).',
    );
  }

  console.log(`Target database: ${describePgTarget()}`);
  const ds = await initPg([]);

  try {
    let filterUserId = userId;
    if (email) {
      // Legacy rows are mixed-case: match case-insensitively, prefer the exact spelling,
      // and refuse to guess between two case variants.
      const rows = await ds.query<{ id: number; email: string }[]>(
        `SELECT id, email FROM users WHERE LOWER(email) = LOWER($1)
         ORDER BY (email = $1) DESC, id`,
        [email],
      );
      const exact = rows.find((r) => r.email === email);
      if (!exact && rows.length > 1) {
        throw new Error(
          `${rows.length} users match ${email} ignoring case (ids ${rows
            .map((r) => r.id)
            .join(', ')}); rerun with --userId.`,
        );
      }
      const user = exact ?? rows[0];
      if (!user) throw new Error(`No user with email ${email}`);
      filterUserId = user.id;
    }

    const scoped = filterUserId != null;
    const [counts] = await ds.query<{ attempts: string; answers: string }[]>(
      scoped
        ? `SELECT
             (SELECT COUNT(*) FROM exam_attempts WHERE "userId" = $1)::text AS attempts,
             (SELECT COUNT(*) FROM user_answers a
                JOIN exam_attempts t ON a."attemptId" = t.id
               WHERE t."userId" = $1)::text AS answers`
        : `SELECT
             (SELECT COUNT(*) FROM exam_attempts)::text AS attempts,
             (SELECT COUNT(*) FROM user_answers)::text AS answers`,
      scoped ? [filterUserId] : [],
    );
    console.log(
      `Would delete: ${counts.attempts} attempts, ${counts.answers} answers` +
        (scoped ? ` (userId=${filterUserId})` : ' (ALL users)'),
    );

    if (!yes) {
      console.log('Dry run: nothing deleted. Add --yes to delete.');
      return;
    }

    await ds.transaction(async (m) => {
      if (scoped) {
        // user_answers go with their attempt (FK ON DELETE CASCADE).
        await m.query(`DELETE FROM exam_attempts WHERE "userId" = $1`, [
          filterUserId,
        ]);
      } else {
        await m.query(`DELETE FROM user_answers`);
        await m.query(`DELETE FROM exam_attempts`);
      }
    });
    console.log('Exam history cleared.');
  } finally {
    await ds.destroy();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
