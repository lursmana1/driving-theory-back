import { randomBytes, timingSafeEqual } from 'crypto';
import type { CookieOptions, Request } from 'express';
import type {
  Metadata,
  StateStoreStoreCallback,
  StateStoreVerifyCallback,
} from 'passport-oauth2';
import { readCookie } from '../common/utils/cookie.util.js';

export const GOOGLE_STATE_COOKIE = 'google_oauth_state';

/** Long enough to pick an account and pass Google's own checks. */
const STATE_MAX_AGE_MS = 15 * 60_000;
const STATE_PATTERN = /^[a-f0-9]{64}$/;

function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    // Lax still goes with Google's top-level redirect back to the callback.
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/auth/google',
  };
}

/**
 * OAuth `state` kept in a short-lived cookie (the API has no sessions): the
 * callback only works in the browser that started the login, so nobody can
 * sign a visitor into another account with a prepared callback link (W6).
 *
 * passport-oauth2 picks the call signature by the number of parameters:
 * keep `store` at 3 and `verify` at 4.
 */
export class GoogleStateStore {
  store(req: Request, _meta: Metadata, callback: StateStoreStoreCallback) {
    // A login already open in another tab keeps working: same browser, same value.
    const current = readCookie(req.headers.cookie, GOOGLE_STATE_COOKIE);
    const state =
      current && STATE_PATTERN.test(current)
        ? current
        : randomBytes(32).toString('hex');
    req.res!.cookie(GOOGLE_STATE_COOKIE, state, {
      ...cookieOptions(),
      maxAge: STATE_MAX_AGE_MS,
    });
    callback(null, state);
  }

  verify(
    req: Request,
    state: unknown,
    _meta: Metadata,
    callback: StateStoreVerifyCallback,
  ) {
    const expected = readCookie(req.headers.cookie, GOOGLE_STATE_COOKIE);
    req.res!.clearCookie(GOOGLE_STATE_COOKIE, cookieOptions());
    const ok =
      expected !== null &&
      STATE_PATTERN.test(expected) &&
      // `?state=a&state=b` arrives as an array
      typeof state === 'string' &&
      STATE_PATTERN.test(state) &&
      timingSafeEqual(Buffer.from(expected), Buffer.from(state));
    callback(null, ok, ok ? state : { message: 'Invalid OAuth state' });
  }
}
