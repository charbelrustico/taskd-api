import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppException } from '../errors/app.exception';
import { ErrorCode } from '../errors/error-codes';
import { REQUIRED_CAPABILITIES } from './require-roles.decorator';
import type { Capability } from './require-roles.decorator';
import type { AuthenticatedRequest } from '../../modules/identity/auth/types/session';
import type { UserRole } from '../../modules/identity/auth/types/registration';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Capability[]>(
      REQUIRED_CAPABILITIES,
      [context.getHandler(), context.getClass()],
    );

    if (!required?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user) {
      throw new AppException({
        statusCode: 401,
        code: ErrorCode.UNAUTHENTICATED,
        message: 'Authentication required',
      });
    }

    const capabilities = roleCapabilities(user.role);

    if (required.some((capability) => capabilities.has(capability))) {
      return true;
    }

    throw new AppException({
      statusCode: 403,
      code: ErrorCode.FORBIDDEN_CAPABILITY,
      message: 'Required capability is missing',
    });
  }
}

function roleCapabilities(role: UserRole): Set<Capability> {
  if (role === 'both') {
    return new Set(['delegator', 'collaborator']);
  }

  return role === 'none' ? new Set() : new Set([role]);
}
