import type { Response } from 'express';
import { SESSION_COOKIE_NAME, SESSION_IDLE_MS } from './auth.constants';
import { AuthController } from './auth.controller';
import type { AuthService } from './auth.service';
import type { PublicUser } from './types/registration';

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

const authResult = {
  user,
  session: { token: 'token-1', expiresAt: new Date(Date.now() + 60_000) },
};

type FakeResponse = Omit<Response, 'cookie' | 'clearCookie'> & {
  cookie: jest.Mock;
  clearCookie: jest.Mock;
};

function createResponse(): FakeResponse {
  return {
    cookie: jest.fn(),
    clearCookie: jest.fn(),
  } as unknown as FakeResponse;
}

function createAuth() {
  return {
    register: jest.fn().mockResolvedValue(authResult),
    login: jest.fn().mockResolvedValue(authResult),
    logout: jest.fn().mockResolvedValue(undefined),
  };
}

const originalNodeEnv = process.env.NODE_ENV;
const originalCookieSecure = process.env.COOKIE_SECURE;

afterEach(() => {
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  if (originalCookieSecure === undefined) delete process.env.COOKIE_SECURE;
  else process.env.COOKIE_SECURE = originalCookieSecure;
});

describe('US-03 AuthController register', () => {
  it('Given a valid registration result, When registering, Then only the user is returned', async () => {
    const response = createResponse();
    const auth = createAuth();
    const controller = new AuthController(auth as unknown as AuthService);

    const result = await controller.register({} as never, response);

    expect(result).toEqual({ user });
  });

  it('Given a valid registration result, When registering, Then the session cookie is set', async () => {
    const response = createResponse();
    const auth = createAuth();
    const controller = new AuthController(auth as unknown as AuthService);

    await controller.register({} as never, response);

    expect(response.cookie).toHaveBeenCalledWith(
      SESSION_COOKIE_NAME,
      'token-1',
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: SESSION_IDLE_MS,
      }),
    );
  });

  it('Given COOKIE_SECURE true in production, When registering, Then the cookie is secure', async () => {
    process.env.NODE_ENV = 'production';
    process.env.COOKIE_SECURE = 'true';
    const response = createResponse();
    const auth = createAuth();
    const controller = new AuthController(auth as unknown as AuthService);

    await controller.register({} as never, response);

    expect(response.cookie).toHaveBeenCalledWith(
      SESSION_COOKIE_NAME,
      'token-1',
      expect.objectContaining({ secure: true }),
    );
  });

  it('Given HTTP production with COOKIE_SECURE false, When registering, Then the cookie is not secure', async () => {
    process.env.NODE_ENV = 'production';
    process.env.COOKIE_SECURE = 'false';
    const response = createResponse();
    const auth = createAuth();
    const controller = new AuthController(auth as unknown as AuthService);

    await controller.register({} as never, response);

    expect(response.cookie).toHaveBeenCalledWith(
      SESSION_COOKIE_NAME,
      'token-1',
      expect.objectContaining({ secure: false }),
    );
  });
});

describe('US-05 AuthController login', () => {
  it('Given a valid login result, When logging in, Then only the user is returned', async () => {
    const response = createResponse();
    const auth = createAuth();
    const controller = new AuthController(auth as unknown as AuthService);

    const result = await controller.login({} as never, response);

    expect(result).toEqual({ user });
  });

  it('Given a valid login result, When logging in, Then the session cookie is set', async () => {
    const response = createResponse();
    const auth = createAuth();
    const controller = new AuthController(auth as unknown as AuthService);

    await controller.login({} as never, response);

    expect(response.cookie).toHaveBeenCalledWith(
      SESSION_COOKIE_NAME,
      'token-1',
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: SESSION_IDLE_MS,
      }),
    );
  });
});

describe('US-05 AuthController session', () => {
  it('Given the current user, When reading me, Then the user is returned', () => {
    const auth = createAuth();
    const controller = new AuthController(auth as unknown as AuthService);

    const result = controller.getCurrentUser(user);

    expect(result).toEqual({ user });
  });

  it('Given a session id, When logging out, Then the session is revoked', async () => {
    const response = createResponse();
    const auth = createAuth();
    const controller = new AuthController(auth as unknown as AuthService);

    await controller.logout('session-1', response);

    expect(auth.logout).toHaveBeenCalledWith('session-1');
  });

  it('Given a session id, When logging out, Then the cookie is cleared', async () => {
    const response = createResponse();
    const auth = createAuth();
    const controller = new AuthController(auth as unknown as AuthService);

    await controller.logout('session-1', response);

    expect(response.clearCookie).toHaveBeenCalledWith(
      SESSION_COOKIE_NAME,
      expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/' }),
    );
  });
});
