import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { resolveGoogleFailedUrl } from './auth-url.util';

/**
 * Google callback only. A cancelled login or a missing / expired `state` is a
 * page load, not an API call: back to the login page (with its message) instead of a JSON 401.
 */
@Catch(UnauthorizedException)
export class GoogleLoginFailedFilter implements ExceptionFilter {
  catch(_exception: UnauthorizedException, host: ArgumentsHost): void {
    host
      .switchToHttp()
      .getResponse<Response>()
      .redirect(resolveGoogleFailedUrl());
  }
}
