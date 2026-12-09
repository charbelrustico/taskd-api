import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppException } from '../../../../common/errors/app.exception';
import { ErrorCode } from '../../../../common/errors/error-codes';
import { SESSION_COOKIE_NAME } from '../auth.constants';
import { AuthRepository } from '../repositories/auth.repository';
import type {
  AuthenticatedRequest,
  SessionTokenPayload,
} from '../types/session';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly repository: AuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const token = cookies?.[SESSION_COOKIE_NAME];

    if (typeof token !== 'string' || token.length === 0) {
      throw unauthenticated();
    }

    let payload: unknown;

    try {
      payload = await this.jwt.verifyAsync<Record<string, unknown>>(token);
    } catch {
      throw unauthenticated();
    }

    if (!isSessionTokenPayload(payload)) {
      throw unauthenticated();
    }

    const session = await this.repository.findActiveSession(
      payload.sub,
      payload.sid,
    );

    if (!session) {
      throw unauthenticated();
    }

    if (session.isSuspended) {
      throw new AppException({
        statusCode: 403,
        code: ErrorCode.ACCOUNT_SUSPENDED,
        message: 'Account suspended',
      });
    }

    await this.repository.touchSession(payload.sid);

    request.user = session.user;
    request.sessionId = payload.sid;

    return true;
  }
}

function unauthenticated(): AppException {
  return new AppException({
    statusCode: 401,
    code: ErrorCode.UNAUTHENTICATED,
    message: 'Authentication required',
  });
}

function isSessionTokenPayload(value: unknown): value is SessionTokenPayload {
  return (
    typeof value === 'object' &&
    value !== null &&
    'sub' in value &&
    typeof value.sub === 'string' &&
    'sid' in value &&
    typeof value.sid === 'string'
  );
}
