import type { ExecutionContext } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import { ErrorCode } from '../../../../common/errors/error-codes';
import { SESSION_COOKIE_NAME } from '../auth.constants';
import type { AuthRepository } from '../repositories/auth.repository';
import type {
  AuthenticatedRequest,
  SessionTokenPayload,
} from '../types/session';
import type { PublicUser } from '../types/registration';
import { SessionGuard } from './session.guard';

jest.mock('@nestjs/jwt', () => ({
  JwtService: class JwtService {},
}));

const user: PublicUser = {
  id: 'user-1',
  lastName: 'Houngbo',
  firstName: 'Aïcha Marie',
  email: 'aicha.houngbo@example.com',
  phoneNumber: '+2290197123456',
  profession: 'Développeuse front-end',
  role: 'both',
};

const payload: SessionTokenPayload = { sub: user.id, sid: 'session-1' };

function createContext(cookies?: Record<string, unknown>) {
  const request = { cookies } as AuthenticatedRequest;

  return {
    context: {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext,
    request,
  };
}

function createGuard() {
  const verifyAsync = jest.fn().mockResolvedValue(payload);
  const findActiveSession = jest
    .fn()
    .mockResolvedValue({ user, isSuspended: false });
  const touchSession = jest.fn().mockResolvedValue(undefined);
  const jwt = { verifyAsync } as unknown as JwtService;
  const repository = {
    findActiveSession,
    touchSession,
  } as unknown as AuthRepository;

  return {
    guard: new SessionGuard(jwt, repository),
    verifyAsync,
    findActiveSession,
    touchSession,
  };
}

describe('US-05 SessionGuard', () => {
  it('Given no cookies, When activating the guard, Then access is denied', async () => {
    const { guard } = createGuard();
    const { context } = createContext(undefined);

    const activation = guard.canActivate(context);

    await expect(activation).rejects.toMatchObject({
      code: ErrorCode.UNAUTHENTICATED,
    });
  });

  it('Given an empty session cookie, When activating the guard, Then access is denied', async () => {
    const { guard } = createGuard();
    const { context } = createContext({ [SESSION_COOKIE_NAME]: '' });

    const activation = guard.canActivate(context);

    await expect(activation).rejects.toMatchObject({
      code: ErrorCode.UNAUTHENTICATED,
    });
  });

  it('Given a non-string session cookie, When activating the guard, Then access is denied', async () => {
    const { guard } = createGuard();
    const { context } = createContext({ [SESSION_COOKIE_NAME]: 123 });

    const activation = guard.canActivate(context);

    await expect(activation).rejects.toMatchObject({
      code: ErrorCode.UNAUTHENTICATED,
    });
  });

  it('Given an invalid token, When activating the guard, Then access is denied', async () => {
    const { guard, verifyAsync } = createGuard();
    verifyAsync.mockRejectedValue(new Error('invalid token'));
    const { context } = createContext({ [SESSION_COOKIE_NAME]: 'token' });

    const activation = guard.canActivate(context);

    await expect(activation).rejects.toMatchObject({
      code: ErrorCode.UNAUTHENTICATED,
    });
  });

  it('Given a null payload, When activating the guard, Then access is denied', async () => {
    const { guard, verifyAsync } = createGuard();
    verifyAsync.mockResolvedValue(null);
    const { context } = createContext({ [SESSION_COOKIE_NAME]: 'token' });

    const activation = guard.canActivate(context);

    await expect(activation).rejects.toMatchObject({
      code: ErrorCode.UNAUTHENTICATED,
    });
  });

  it('Given a payload without subject, When activating the guard, Then access is denied', async () => {
    const { guard, verifyAsync } = createGuard();
    verifyAsync.mockResolvedValue({ sid: 'session-1' });
    const { context } = createContext({ [SESSION_COOKIE_NAME]: 'token' });

    const activation = guard.canActivate(context);

    await expect(activation).rejects.toMatchObject({
      code: ErrorCode.UNAUTHENTICATED,
    });
  });

  it('Given a non-string subject, When activating the guard, Then access is denied', async () => {
    const { guard, verifyAsync } = createGuard();
    verifyAsync.mockResolvedValue({ sub: 1, sid: 'session-1' });
    const { context } = createContext({ [SESSION_COOKIE_NAME]: 'token' });

    const activation = guard.canActivate(context);

    await expect(activation).rejects.toMatchObject({
      code: ErrorCode.UNAUTHENTICATED,
    });
  });

  it('Given a payload without session id, When activating the guard, Then access is denied', async () => {
    const { guard, verifyAsync } = createGuard();
    verifyAsync.mockResolvedValue({ sub: user.id });
    const { context } = createContext({ [SESSION_COOKIE_NAME]: 'token' });

    const activation = guard.canActivate(context);

    await expect(activation).rejects.toMatchObject({
      code: ErrorCode.UNAUTHENTICATED,
    });
  });

  it('Given no active session, When activating the guard, Then access is denied', async () => {
    const { guard, findActiveSession } = createGuard();
    findActiveSession.mockResolvedValue(null);
    const { context } = createContext({ [SESSION_COOKIE_NAME]: 'token' });

    const activation = guard.canActivate(context);

    await expect(activation).rejects.toMatchObject({
      code: ErrorCode.UNAUTHENTICATED,
    });
  });

  it('Given an active session, When activating the guard, Then access is granted', async () => {
    const { guard } = createGuard();
    const { context } = createContext({ [SESSION_COOKIE_NAME]: 'token' });

    const allowed = await guard.canActivate(context);

    expect(allowed).toBe(true);
  });

  it('Given an active session, When activating the guard, Then the user is attached to the request', async () => {
    const { guard } = createGuard();
    const { context, request } = createContext({
      [SESSION_COOKIE_NAME]: 'token',
    });

    await guard.canActivate(context);

    expect(request.user).toEqual(user);
  });

  it('Given an active session, When activating the guard, Then the session id is attached to the request', async () => {
    const { guard } = createGuard();
    const { context, request } = createContext({
      [SESSION_COOKIE_NAME]: 'token',
    });

    await guard.canActivate(context);

    expect(request.sessionId).toBe('session-1');
  });

  it('Given an active session, When activating the guard, Then the session activity is refreshed', async () => {
    const { guard, touchSession } = createGuard();
    const { context } = createContext({ [SESSION_COOKIE_NAME]: 'token' });

    await guard.canActivate(context);

    expect(touchSession).toHaveBeenCalledWith('session-1');
  });

  it('Given a valid session for a suspended account, When activating the guard, Then the account is forbidden', async () => {
    const { guard, findActiveSession } = createGuard();
    findActiveSession.mockResolvedValue({ user, isSuspended: true });
    const { context } = createContext({ [SESSION_COOKIE_NAME]: 'token' });

    const activation = guard.canActivate(context);

    await expect(activation).rejects.toMatchObject({
      code: ErrorCode.ACCOUNT_SUSPENDED,
    });
  });
});
