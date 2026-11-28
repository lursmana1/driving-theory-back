import { ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import { timingSafeEqual } from 'crypto';
import type { Request } from 'express';

/** Header the Next.js server sends on its server-side (SSR) API calls. */
export const SSR_KEY_HEADER = 'x-ssr-key';

/** Constant-time compare, so the key can't be guessed byte by byte from response times. */
export function ssrKeyMatches(
  sent: string | string[] | undefined,
  expected: string | undefined,
): boolean {
  if (!expected || typeof sent !== 'string') return false;
  const a = Buffer.from(sent);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The global rate limit (120/min per IP) also hit the frontend server: every page it renders
 * (tickets, blogs, subject picker) calls the API from that one IP, so all visitors and crawlers
 * shared a single 120/min and pages broke under load. Its calls carry SSR_API_KEY and skip the
 * limit. GET only: the server never logs in or writes, so a leaked key can't be used to brute-force
 * auth. Everyone else keeps the normal limits.
 */
@Injectable()
export class SsrThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    reflector: Reflector,
    private readonly config: ConfigService,
  ) {
    super(options, storageService, reflector);
  }

  protected async shouldSkip(context: ExecutionContext): Promise<boolean> {
    if (context.getType() === 'http') {
      const req = context.switchToHttp().getRequest<Request>();
      if (
        req.method === 'GET' &&
        ssrKeyMatches(
          req.headers[SSR_KEY_HEADER],
          this.config.get<string>('SSR_API_KEY'),
        )
      ) {
        return true;
      }
    }
    return super.shouldSkip(context);
  }
}
