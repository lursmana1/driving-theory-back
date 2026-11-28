/**
 * Parse comma-separated string into array of numbers.
 * e.g. "1,2,3" -> [1, 2, 3]
 */
export function parseIdList(value: string | undefined): number[] | undefined {
  if (!value?.trim()) return undefined;
  return value
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter(Number.isFinite);
}

/** Highest subject id accepted in a query filter (ids are small catalog ints). */
export const MAX_SUBJECT_ID = 10_000;

/**
 * class-transformer `@Transform` for id-list query params:
 * `?subjects=1,2,3` or `?subjects=1&subjects=2,3` → `[1, 2, 3]`. Empty segments are dropped
 * (`1,` → `[1]`); nothing left means "not given". Non-numeric segments become `NaN`, so the
 * DTO's `@IsInt({ each: true })` rejects them instead of silently dropping them.
 */
export function toIdList({ value }: { value: unknown }): unknown {
  if (value == null) return undefined;
  const parts = Array.isArray(value) ? value : [value];
  if (!parts.every((part) => typeof part === 'string')) return value;
  const ids = parts
    .flatMap((part) => part.split(','))
    .map((part) => part.trim())
    .filter((part) => part !== '');
  return ids.length ? ids.map(Number) : undefined;
}
