import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import type { Capability } from './require-roles.decorator';

function makeContext(
  role?: 'delegator' | 'collaborator' | 'both' | 'none',
): Parameters<RolesGuard['canActivate']>[0] {
  return {
    getHandler: () => 'handler',
    getClass: () => 'controller',
    switchToHttp: () => ({
      getRequest: () => (role === undefined ? {} : { user: { role } }),
    }),
  } as never;
}

describe('US-03 RolesGuard', () => {
  const reflector = {
    getAllAndOverride: jest.fn<Capability[] | undefined, [string, unknown[]]>(),
  };
  const guard = new RolesGuard(reflector as unknown as Reflector);

  beforeEach(() => {
    reflector.getAllAndOverride.mockReset();
  });

  it('Given a route without capability metadata, When checking access, Then it is allowed', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);

    expect(guard.canActivate(makeContext())).toBe(true);
  });

  it('Given a delegator route, When a both user accesses it, Then the capability is granted', () => {
    reflector.getAllAndOverride.mockReturnValue(['delegator']);

    expect(guard.canActivate(makeContext('both'))).toBe(true);
  });

  it('Given a collaborator route, When a delegator accesses it, Then access is forbidden', () => {
    reflector.getAllAndOverride.mockReturnValue(['collaborator']);

    expect(() => guard.canActivate(makeContext('delegator'))).toThrow(
      'Required capability is missing',
    );
  });

  it('Given a protected route without an authenticated user, When checking access, Then authentication is required', () => {
    reflector.getAllAndOverride.mockReturnValue(['collaborator']);

    expect(() => guard.canActivate(makeContext())).toThrow(
      'Authentication required',
    );
  });
});
