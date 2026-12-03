import {
  Controller,
  HttpCode,
  Post,
  Body,
  Res,
  Get,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { PasswordResetService } from './password-reset.service';
import { AuthGuard } from '@nestjs/passport';
import { JwtAuthGuard } from './jwt-auth.guard';
import {
  resolveApiPublicUrl,
  resolveGoogleCallbackUrl,
  resolveGoogleLoginUrl,
} from './auth-url.util';
import { ACCESS_TOKEN_MAX_AGE_MS } from './auth.constants';
import { GoogleLoginFailedFilter } from './google-login-failed.filter';

function getCookieOptions(): CookieOptions {
  const isProduction = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    // Frontend (prava.ge) and API (api.prava.ge) are the same site, so Lax cookies still go
    // with the frontend's credentialed requests, and cross-site requests never carry the
    // session: CSRF protection no longer rests on the CORS check alone (audit A18). A frontend
    // on a different registrable domain would need 'none' again.
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
    maxAge: ACCESS_TOKEN_MAX_AGE_MS,
  };
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly passwordResetService: PasswordResetService,
  ) {}

  /** Frontend: redirect the browser to `googleLoginUrl` from this response. */
  @Get('config')
  getAuthConfig() {
    return {
      googleLoginUrl: resolveGoogleLoginUrl(),
      googleCallbackUrl: resolveGoogleCallbackUrl(),
      apiPublicUrl: resolveApiPublicUrl(),
    };
  }

  @Get('google')
  @UseGuards(AuthGuard('google'))
  async googleAuth() {
    // Guard redirects to Google
  }

  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  @UseFilters(GoogleLoginFailedFilter)
  async googleAuthCallback(
    @Req()
    req: Request & { user: { googleId: string; email: string; name: string } },
    @Res() res: Response,
  ) {
    const result = await this.authService.validateOrCreateGoogleUser(
      req.user.googleId,
      req.user.email,
      req.user.name,
    );

    // Token travels only in the httpOnly cookie — never the URL, which would
    // leak it into browser history, Referer headers and proxy logs.
    res.cookie('access_token', result.access_token, getCookieOptions());
    res.redirect(process.env.GOOGLE_REDIRECT_AFTER_LOGIN || '/');
  }

  @Post('register')
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register({
      name: dto.name,
      email: dto.email,
      password: dto.password,
      surname: dto.surname,
    });

    res.cookie('access_token', result.access_token, getCookieOptions());

    // The token travels only in the httpOnly cookie; scripts never see it.
    return { user: result.user };
  }

  @Post('login')
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(dto.email, dto.password);

    res.cookie('access_token', result.access_token, getCookieOptions());

    // The token travels only in the httpOnly cookie; scripts never see it.
    return { user: result.user };
  }

  /**
   * Public. Always 200 with the same body, whether or not the address has an
   * account (no account enumeration); the email is sent in the background.
   */
  @Post('forgot-password')
  @HttpCode(200)
  @Throttle({ default: { ttl: 15 * 60_000, limit: 5 } })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    this.passwordResetService.requestReset(dto.email, dto.locale ?? 'ka');
    return { ok: true };
  }

  /**
   * Public. Sets the new password from an emailed link, signs out every other
   * device (tokenVersion) and signs this browser in.
   */
  @Post('reset-password')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.passwordResetService.resetPassword(
      dto.token,
      dto.password,
    );
    res.cookie('access_token', result.access_token, getCookieOptions());
    return { user: result.user };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(
    @Req()
    req: Request & { user: { userId: number; email: string; type: string } },
  ) {
    return this.authService.getMe(req.user.userId);
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie('access_token', getCookieOptions());
    return { ok: true };
  }
}
