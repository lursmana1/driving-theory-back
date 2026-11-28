import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { StartAttemptQueryDto } from './start-attempt-query.dto';

/** What the frontend sends: one category, optional subjects and count. */
const BASE = { categories: '1' };

function build(query: Record<string, string | string[]>) {
  return plainToInstance(StartAttemptQueryDto, query);
}

async function errorsFor(query: Record<string, string | string[]>) {
  return validate(build(query));
}

describe('StartAttemptQueryDto', () => {
  describe('count', () => {
    it('accepts a missing count', async () => {
      expect(await errorsFor(BASE)).toHaveLength(0);
    });

    it('treats an empty count as missing, not as 0', async () => {
      const dto = build({ ...BASE, count: '' });
      expect(await validate(dto)).toHaveLength(0);
      expect(dto.count).toBeUndefined();
    });

    it('converts a numeric string within bounds', async () => {
      const dto = build({ ...BASE, count: '30' });
      expect(await validate(dto)).toHaveLength(0);
      expect(dto.count).toBe(30);
    });

    it.each(['-5', '0', '1', '9', '41', '100000', '12.5', 'abc'])(
      'rejects count=%s',
      async (count) => {
        expect(await errorsFor({ ...BASE, count })).toHaveLength(1);
      },
    );
  });

  describe('categories', () => {
    it('parses the single category the frontend sends', async () => {
      const dto = build({ categories: '0' });
      expect(await validate(dto)).toHaveLength(0);
      expect(dto.categories).toEqual([0]);
    });

    it.each([
      ['missing', {}],
      ['empty', { categories: '' }],
      ['two categories', { categories: '1,0' }],
      ['out of range', { categories: '10' }],
      ['negative', { categories: '-1' }],
      ['not a number', { categories: 'b' }],
    ])('rejects %s', async (_label, query) => {
      expect(await errorsFor(query)).toHaveLength(1);
    });
  });

  describe('subjects', () => {
    it('parses a comma list and repeated params', async () => {
      const dto = build({ ...BASE, subjects: ['3,5', '7'] });
      expect(await validate(dto)).toHaveLength(0);
      expect(dto.subjects).toEqual([3, 5, 7]);
    });

    it('treats an empty list as no filter', async () => {
      const dto = build({ ...BASE, subjects: '' });
      expect(await validate(dto)).toHaveLength(0);
      expect(dto.subjects).toBeUndefined();
    });

    it.each([
      ['a non-numeric id', '3,x'],
      ['a fractional id', '3.5'],
      ['too many ids', Array.from({ length: 51 }, (_, i) => i + 1).join(',')],
    ])('rejects %s', async (_label, subjects) => {
      expect(await errorsFor({ ...BASE, subjects })).toHaveLength(1);
    });
  });
});
