import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Repository } from 'typeorm';
import { readCookie } from '../common/utils/cookie.util.js';
import { parsePgInt } from '../common/utils/pg-row.util.js';
import { User } from '../users/entities/user.entity';
import type { UserRole } from './user-role';

export type JwtPayload = {
  sub: number;
  email: string;
  /** Still signed, never trusted: the role comes from the user row. */
  type?: UserRole;
  /** `users.tokenVersion` at signing time; absent on older tokens. */
  ver?: number;
};

function cookieExtractor(req?: {
  headers?: { cookie?: string };
}): string | null {
  return readCookie(req?.headers?.cookie, 'access_token');
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {
    const secret = configService.get<string>('JWT_SECRET');
    if (!secret) {
      throw new Error('JWT_SECRET is not defined in configuration');
    }

    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        cookieExtractor,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: secret,
      algorithms: ['HS256'],
    });
  }

  /**
   * Rejects a token signed before the user's last password reset
   * (`tokenVersion`), or whose user no longer exists. Tokens from before this
   * check have no `ver` and count as version 0. The role is read from the
   * same row, so a role change works at once (W5). One primary-key read per
   * authenticated request.
   */
  async validate(payload: JwtPayload) {
    const [row] = await this.users.query<
      { tokenVersion: number | string; type: string }[]
    >('SELECT "tokenVersion", type FROM users WHERE id = $1', [payload.sub]);
    if (!row || parsePgInt(row.tokenVersion) !== (payload.ver ?? 0)) {
      throw new UnauthorizedException();
    }

    // This becomes req.user
    return {
      userId: payload.sub,
      email: payload.email,
      type: (row.type === 'admin' ? 'admin' : 'user') satisfies UserRole,
    };
  }
}
