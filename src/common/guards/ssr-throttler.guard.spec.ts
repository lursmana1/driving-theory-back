import { ExecutionContext } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import {
  SSR_KEY_HEADER,
  SsrThrottlerGuard,
  ssrKeyMatches,
} from './ssr-throttler.guard';

describe('ssrKeyMatches', () => {
  it('accepts the exact key', () => {
    expect(ssrKeyMatches('secret-123', 'secret-123')).toBe(true);
  });

  it('rejects a wrong key, a different length and a missing header', () => {
    expect(ssrKeyMatches('secret-124', 'secret-123')).toBe(false);
    expect(ssrKeyMatches('secret', 'secret-123')).toBe(false);
    expect(ssrKeyMatches(undefined, 'secret-123')).toBe(false);
    expect(ssrKeyMatches(['secret-123'], 'secret-123')).toBe(false);
  });

  it('never matches when the server has no key set', () => {
    expect(ssrKeyMatches('', undefined)).toBe(false);
    expect(ssrKeyMatches('', '')).toBe(false);
    expect(ssrKeyMatches('anything', undefined)).toBe(false);
  });
});

describe('SsrThrottlerGuard.shouldSkip', () => {
  async function guardWith(key?: string) {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [() => (key === undefined ? {} : { SSR_API_KEY: key })],
        }),
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
      ],
      providers: [SsrThrottlerGuard],
    }).compile();
    const guard = module.get(SsrThrottlerGuard);
    return (method: string, headers: Record<string, string> = {}) =>
      (
        guard as unknown as {
          shouldSkip(ctx: ExecutionContext): Promise<boolean>;
        }
      ).shouldSkip({
        getType: () => 'http',
        switchToHttp: () => ({ getRequest: () => ({ method, headers }) }),
        getHandler: () => () => undefined,
        getClass: () => class {},
      } as unknown as ExecutionContext);
  }

  it('skips the limit for a GET carrying the configured key', async () => {
    const skip = await guardWith('ssr-secret');
    await expect(skip('GET', { [SSR_KEY_HEADER]: 'ssr-secret' })).resolves.toBe(
      true,
    );
  });

  it('keeps the limit on writes even with the key', async () => {
    const skip = await guardWith('ssr-secret');
    await expect(
      skip('POST', { [SSR_KEY_HEADER]: 'ssr-secret' }),
    ).resolves.toBe(false);
  });

  it('keeps the limit for a wrong or missing key', async () => {
    const skip = await guardWith('ssr-secret');
    await expect(skip('GET', { [SSR_KEY_HEADER]: 'guess' })).resolves.toBe(
      false,
    );
    await expect(skip('GET')).resolves.toBe(false);
  });

  it('never skips when the server has no key configured', async () => {
    const skip = await guardWith(undefined);
    await expect(skip('GET', { [SSR_KEY_HEADER]: '' })).resolves.toBe(false);
  });
});
