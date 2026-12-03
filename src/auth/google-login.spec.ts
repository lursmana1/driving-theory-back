import { Controller, Get, Req, UseFilters, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AuthGuard } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import { GoogleLoginFailedFilter } from './google-login-failed.filter';
import { GOOGLE_STATE_COOKIE } from './google-state.store';
import { GoogleStrategy } from './google.strategy';

@Controller('auth')
class TestController {
  @Get('google')
  @UseGuards(AuthGuard('google'))
  start() {}

  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  @UseFilters(GoogleLoginFailedFilter)
  callback(@Req() req: Request) {
    return req.user;
  }
}

type OAuthInternals = {
  _oauth2: { getOAuthAccessToken: jest.Mock };
  _loadUserProfile: jest.Mock;
};

/** The real strategy, guard and filter over HTTP; only Google's answers are faked. */
describe('Google login state', () => {
  let app: NestExpressApplication;
  let base: string;
  let exchange: jest.Mock;

  beforeAll(async () => {
    process.env.GOOGLE_REDIRECT_AFTER_LOGIN = 'https://prava.ge';
    const moduleRef = await Test.createTestingModule({
      controllers: [TestController],
      providers: [
        GoogleStrategy,
        { provide: ConfigService, useValue: { get: () => 'test' } },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();

    const strategy = app.get<GoogleStrategy, OAuthInternals>(GoogleStrategy);
    exchange = jest.fn(
      (_c: string, _p: object, cb: (...a: unknown[]) => void) =>
        cb(null, 'token', null, {}),
    );
    strategy._oauth2.getOAuthAccessToken = exchange;
    strategy._loadUserProfile = jest.fn(
      (_t: string, cb: (...a: unknown[]) => void) =>
        cb(null, { id: 'g1', emails: [{ value: 'a@x.ge', verified: true }] }),
    );
  });

  beforeEach(() => exchange.mockClear());
  afterAll(async () => {
    delete process.env.GOOGLE_REDIRECT_AFTER_LOGIN;
    await app.close();
  });

  const get = (path: string, cookie?: string) =>
    fetch(base + path, {
      redirect: 'manual',
      headers: cookie ? { cookie } : {},
    });

  async function start(cookie?: string) {
    const res = await get('/auth/google', cookie);
    const url = new URL(res.headers.get('location')!);
    const setCookie = res.headers.get('set-cookie')!;
    return {
      url,
      setCookie,
      state: url.searchParams.get('state')!,
      cookie: setCookie.split(';')[0],
    };
  }

  it('sends a random state to Google and keeps it in an httpOnly cookie', async () => {
    const a = await start();
    const b = await start();
    expect(a.url.hostname).toBe('accounts.google.com');
    expect(a.state).toMatch(/^[a-f0-9]{64}$/);
    expect(a.cookie).toBe(`${GOOGLE_STATE_COOKIE}=${a.state}`);
    expect(a.setCookie).toMatch(/HttpOnly/);
    expect(a.setCookie).toMatch(/SameSite=Lax/);
    expect(b.state).not.toBe(a.state);
  });

  it('signs in when the state matches, and clears the cookie', async () => {
    const { state, cookie } = await start();
    const res = await get(
      `/auth/google/callback?code=c&state=${state}`,
      cookie,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ googleId: 'g1', email: 'a@x.ge' });
    expect(res.headers.get('set-cookie')).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('a second tab reuses the open login', async () => {
    const first = await start();
    const second = await start(first.cookie);
    expect(second.state).toBe(first.state);
  });

  it.each([
    ['no cookie (a prepared link)', (s: string) => `state=${s}`, false],
    ['another state', () => `state=${'0'.repeat(64)}`, true],
    ['no state', () => '', true],
    ['state sent twice', (s: string) => `state=${s}&state=${s}`, true],
  ])(
    'back to the login page, code never used: %s',
    async (_l, query, withCookie) => {
      const { state, cookie } = await start();
      const res = await get(
        `/auth/google/callback?code=c&${query(state)}`,
        withCookie ? cookie : undefined,
      );
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe(
        'https://prava.ge/auth?error=google',
      );
      expect(exchange).not.toHaveBeenCalled();
    },
  );

  it('a cancelled Google login goes back to the login page', async () => {
    const res = await get('/auth/google/callback?error=access_denied');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(
      'https://prava.ge/auth?error=google',
    );
  });
});
