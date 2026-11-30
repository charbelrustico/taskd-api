import { ExecutionContext } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import type { PublicUser } from '../types/registration';
import type { AuthenticatedRequest } from '../types/session';
import { CurrentSessionId, CurrentUser } from './current-session.decorator';

const user: PublicUser = {
  id: 'user-1',
  lastName: 'Houngbo',
  firstName: 'Aïcha Marie',
  email: 'aicha.houngbo@example.com',
  phoneNumber: '+2290197123456',
  profession: 'Développeuse front-end',
  role: 'both',
};

class ProbeController {
  probe(@CurrentUser() user: PublicUser, @CurrentSessionId() id: string) {
    return { user, id };
  }
}

type ParamFactory = (data: unknown, context: ExecutionContext) => unknown;

function factoryFor(index: number): ParamFactory {
  const metadata = Reflect.getMetadata(
    ROUTE_ARGS_METADATA,
    ProbeController,
    'probe',
  ) as Record<string, { index: number; factory: ParamFactory }>;
  const entry = Object.values(metadata).find(
    (candidate) => candidate.index === index,
  );

  if (!entry) throw new Error(`No parameter factory at index ${index}`);
  return entry.factory;
}

function contextFor() {
  const request = { user, sessionId: 'session-1' } as AuthenticatedRequest;

  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('TECH-10 CurrentUser decorator', () => {
  it('Given a request with a user, When extracting the user, Then the user is returned', () => {
    const context = contextFor();

    const result = factoryFor(0)(undefined, context);

    expect(result).toEqual(user);
  });
});

describe('TECH-10 CurrentSessionId decorator', () => {
  it('Given a request with a session id, When extracting the session id, Then the id is returned', () => {
    const context = contextFor();

    const result = factoryFor(1)(undefined, context);

    expect(result).toBe('session-1');
  });
});
