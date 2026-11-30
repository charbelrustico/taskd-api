import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { PublicUser } from '../types/registration';
import type { AuthenticatedRequest } from '../types/session';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): PublicUser => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.user;
  },
);

export const CurrentSessionId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.sessionId;
  },
);
