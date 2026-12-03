import {
  CREATE_PLAN_SQL,
  DELETE_PLAN_SQL,
  planWriteQuery,
  UPDATE_PLAN_SQL,
  UPSERT_PLAN_SQL,
  type PlanWriteValues,
} from './saved-plans.sql';

const placeholders = (sql: string) =>
  [...new Set(sql.match(/\$\d+/g) ?? [])].sort();

describe('saved plan SQL', () => {
  it.each([
    ['upsert', UPSERT_PLAN_SQL, 7],
    ['create', CREATE_PLAN_SQL, 7],
    ['update', UPDATE_PLAN_SQL, 8],
  ])('%s uses exactly $1..$%i and returns the revision', (_l, sql, n) => {
    expect(placeholders(sql)).toEqual(
      Array.from({ length: n }, (_, i) => `$${i + 1}`).sort(),
    );
    expect(sql).toMatch(
      /RETURNING revision\s*\)[\s\S]*SELECT revision FROM saved$/,
    );
    // A new row takes the DB default for createdAt.
    expect(sql).not.toMatch(/INSERT INTO study_plans \([^)]*createdAt/);
  });

  it.each([
    ['upsert', UPSERT_PLAN_SQL],
    ['update', UPDATE_PLAN_SQL],
  ])(
    '%s moves createdAt only when the plan is replaced by another',
    (_l, sql) => {
      expect(sql).toMatch(/"createdAt" = CASE\s+WHEN \(/);
      expect(sql).toMatch(
        /IS DISTINCT FROM[\s\S]*THEN[\s\S]*ELSE (study_plans\.)?"createdAt"\s+END/,
      );
    },
  );

  it('create never touches createdAt', () => {
    expect(CREATE_PLAN_SQL).not.toContain('"createdAt" =');
  });

  it.each([
    ['upsert', UPSERT_PLAN_SQL],
    ['update', UPDATE_PLAN_SQL],
  ])(
    '%s archives the old plan only when it is replaced by another one with progress',
    (_l, sql) => {
      expect(sql).toContain('INSERT INTO study_plan_history');
      // Only once the write happened (no row in `saved` = no archive).
      expect(sql).toContain('FROM old CROSS JOIN saved');
      expect(sql).toContain(
        'IS DISTINCT FROM ($2::smallint, $3::smallint, $4::date)',
      );
      expect(sql).toContain("old.progress->'done' <> '{}'::jsonb");
    },
  );

  it('create never archives (there was no plan)', () => {
    expect(CREATE_PLAN_SQL).not.toContain('study_plan_history');
  });

  it('delete moves a plan with progress into the history', () => {
    expect(DELETE_PLAN_SQL).toMatch(
      /DELETE FROM study_plans\s+WHERE "userId" = \$1::int/,
    );
    expect(DELETE_PLAN_SQL).toContain('INSERT INTO study_plan_history');
    expect(DELETE_PLAN_SQL).toContain("gone.progress->'done' <> '{}'::jsonb");
    expect(placeholders(DELETE_PLAN_SQL)).toEqual(['$1', '$2']);
  });

  it.each([
    ['upsert', UPSERT_PLAN_SQL],
    ['update', UPDATE_PLAN_SQL],
    ['delete', DELETE_PLAN_SQL],
  ])('%s trims only the caller’s history, only after archiving', (_l, sql) => {
    expect(sql).toMatch(
      /DELETE FROM study_plan_history\s+WHERE EXISTS \(SELECT 1 FROM archived\)[\s\S]*WHERE "userId" = \$1::int\s+ORDER BY "endedAt" DESC, id DESC\s+OFFSET 29/,
    );
  });

  it('every write bumps the revision except a fresh insert (DB default 1)', () => {
    expect(UPSERT_PLAN_SQL).toContain('revision = study_plans.revision + 1');
    expect(UPDATE_PLAN_SQL).toContain('revision = revision + 1');
    expect(CREATE_PLAN_SQL).not.toContain('revision +');
  });

  it('conditional writes: create skips an existing row, update needs the same revision', () => {
    expect(CREATE_PLAN_SQL).toContain('ON CONFLICT ("userId") DO NOTHING');
    expect(UPDATE_PLAN_SQL).toContain(
      'WHERE "userId" = $1::int AND revision = $8::int',
    );
  });

  describe('planWriteQuery', () => {
    const values: PlanWriteValues = {
      userId: 7,
      categoryId: 1,
      dayCount: 14,
      startDay: '2026-11-04',
      examDay: null,
      progress: { done: {}, tests: {}, mistakes: { '0': [5] } },
      updatedAt: new Date('2026-11-19T10:00:00Z'),
    };

    it('no baseRevision: upsert, 7 params, progress as JSON text', () => {
      const { sql, params } = planWriteQuery(values);
      expect(sql).toBe(UPSERT_PLAN_SQL);
      expect(params).toEqual([
        7,
        1,
        14,
        '2026-11-04',
        null,
        '{"done":{},"tests":{},"mistakes":{"0":[5]}}',
        values.updatedAt,
      ]);
    });

    it('baseRevision 0: create only, same params', () => {
      const { sql, params } = planWriteQuery(values, 0);
      expect(sql).toBe(CREATE_PLAN_SQL);
      expect(params).toHaveLength(7);
    });

    it('baseRevision n: update, n is $8', () => {
      const { sql, params } = planWriteQuery(values, 4);
      expect(sql).toBe(UPDATE_PLAN_SQL);
      expect(params).toHaveLength(8);
      expect(params[7]).toBe(4);
    });
  });
});
