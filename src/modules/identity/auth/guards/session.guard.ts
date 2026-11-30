import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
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
      throw new UnauthorizedException();
    }

    let payload: unknown;

    try {
      payload = await this.jwt.verifyAsync<Record<string, unknown>>(token);
    } catch {
      throw new UnauthorizedException();
    }

    if (!isSessionTokenPayload(payload)) {
      throw new UnauthorizedException();
    }

    const user = await this.repository.findActiveSession(
      payload.sub,
      payload.sid,
    );

    if (!user) {
      throw new UnauthorizedException();
    }

    request.user = user;
    request.sessionId = payload.sid;

    return true;
  }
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
