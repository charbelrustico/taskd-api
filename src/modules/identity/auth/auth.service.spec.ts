import type { JwtService } from '@nestjs/jwt';
import { hash, verify } from '@node-rs/argon2';
import { ErrorCode } from '../../../common/errors/error-codes';
import { SESSION_JWT_TTL_SECONDS } from './auth.constants';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { EmailAlreadyUsedError } from './errors/email-already-used.error';
import type { AuthRepository } from './repositories/auth.repository';
import type {
  CreatedUserSession,
  CreateUserWithSessionInput,
  LoginAttemptOutcome,
  UserCredentials,
} from './types/registration';

jest.mock('@nestjs/jwt', () => ({
  JwtService: class JwtService {},
}));

const registerDto: RegisterDto = {
  lastName: 'Houngbo',
  firstName: 'Aïcha Marie',
  phoneNumber: '+2290197123456',
  email: 'aicha.houngbo@example.com',
  profession: 'Développeuse front-end',
  password: 'Motdepasse2026',
  acceptCgu: true,
  role: 'both',
};

const loginDto: LoginDto = {
  email: 'aicha.houngbo@example.com',
  password: 'Motdepasse2026',
};

let credentials: UserCredentials;

beforeAll(async () => {
  credentials = {
    id: 'user-2',
    lastName: 'Houngbo',
    firstName: 'Aïcha Marie',
    phoneNumber: '+2290197123456',
    email: 'aicha.houngbo@example.com',
    profession: 'Développeuse front-end',
    role: 'both',
    passwordHash: await hash(loginDto.password),
    isSuspended: false,
  };
});

describe('US-03/US-04 AuthService register', () => {
  let service: AuthService;
  let createUserWithSession: jest.Mock<
    Promise<CreatedUserSession>,
    [CreateUserWithSessionInput]
  >;
  let signAsync: jest.Mock<Promise<string>, [object, object?]>;

  beforeEach(() => {
    createUserWithSession = jest
      .fn<Promise<CreatedUserSession>, [CreateUserWithSessionInput]>()
      .mockResolvedValue({ userId: 'user-1', sessionId: 'session-1' });
    signAsync = jest
      .fn<Promise<string>, [object, object?]>()
      .mockResolvedValue('token-1');

    const repository = {
      createUserWithSession,
    } as unknown as AuthRepository;
    const jwt = { signAsync } as unknown as JwtService;

    service = new AuthService(repository, jwt);
  });

  it('Given a valid registration payload, When registering, Then the repository receives the fields', async () => {
    const payload = registerDto;

    await service.register(payload);
    const input = createUserWithSession.mock.calls[0][0];

    expect(input).toMatchObject({
      lastName: registerDto.lastName,
      firstName: registerDto.firstName,
      email: registerDto.email,
      phoneNumber: registerDto.phoneNumber,
      profession: registerDto.profession,
      acceptCgu: true,
      role: 'both',
    });
  });

  it('Given a valid registration payload, When registering, Then termsVersion is not sent', async () => {
    const payload = registerDto;

    await service.register(payload);
    const input = createUserWithSession.mock.calls[0][0];

    expect(input).not.toHaveProperty('termsVersion');
  });

  it('Given a valid registration payload, When registering, Then sessionExpiresAt is not sent', async () => {
    const payload = registerDto;

    await service.register(payload);
    const input = createUserWithSession.mock.calls[0][0];

    expect(input).not.toHaveProperty('sessionExpiresAt');
  });

  it('Given a valid registration payload, When registering, Then the password is hashed', async () => {
    const payload = registerDto;

    await service.register(payload);
    const input = createUserWithSession.mock.calls[0][0];

    expect(input.passwordHash).not.toBe(registerDto.password);
  });

  it('Given a valid registration payload, When registering, Then the stored hash verifies the password', async () => {
    const payload = registerDto;

    await service.register(payload);
    const input = createUserWithSession.mock.calls[0][0];

    expect(await verify(input.passwordHash, registerDto.password)).toBe(true);
  });

  it('Given a valid registration payload, When registering, Then the JWT contains the session claims', async () => {
    const payload = registerDto;

    await service.register(payload);

    expect(signAsync).toHaveBeenCalledWith(
      { sub: 'user-1', sid: 'session-1' },
      { expiresIn: SESSION_JWT_TTL_SECONDS },
    );
  });

  it('Given a valid registration payload, When registering, Then the session expiry is a Date', async () => {
    const payload = registerDto;

    const result = await service.register(payload);

    expect(result.session.expiresAt).toBeInstanceOf(Date);
  });

  it('Given a valid registration payload, When registering, Then the session expiry is in the future', async () => {
    const payload = registerDto;

    const result = await service.register(payload);

    expect(result.session.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('Given a valid registration payload, When registering, Then the result contains the user and the token', async () => {
    const payload = registerDto;

    const result = await service.register(payload);

    expect(result).toMatchObject({
      user: {
        id: 'user-1',
        lastName: registerDto.lastName,
        firstName: registerDto.firstName,
        email: registerDto.email,
        phoneNumber: registerDto.phoneNumber,
        profession: registerDto.profession,
        role: 'both',
      },
      session: { token: 'token-1' },
    });
  });

  it('Given the repository reports a duplicate email, When registering, Then a conflict is raised', async () => {
    const error = new EmailAlreadyUsedError();
    createUserWithSession.mockRejectedValue(error);

    const registering = service.register(registerDto);

    await expect(registering).rejects.toMatchObject({
      code: ErrorCode.EMAIL_ALREADY_USED,
    });
  });

  it('Given the repository reports a duplicate email, When registering fails, Then no token is signed', async () => {
    createUserWithSession.mockRejectedValue(new EmailAlreadyUsedError());

    await service.register(registerDto).catch(() => undefined);

    expect(signAsync).not.toHaveBeenCalled();
  });

  it('Given the repository fails, When registering, Then the same error is rethrown', async () => {
    const error = new Error('database down');
    createUserWithSession.mockRejectedValue(error);

    const registering = service.register(registerDto);

    await expect(registering).rejects.toBe(error);
  });

  it('Given the repository fails, When registering fails, Then no token is signed', async () => {
    createUserWithSession.mockRejectedValue(new Error('database down'));

    await service.register(registerDto).catch(() => undefined);

    expect(signAsync).not.toHaveBeenCalled();
  });
});

describe('US-05 AuthService login and session', () => {
  let service: AuthService;
  let findCredentialsByEmail: jest.Mock<
    Promise<UserCredentials | null>,
    [string]
  >;
  let processLoginAttempt: jest.Mock<
    Promise<LoginAttemptOutcome>,
    [string, () => Promise<boolean>]
  >;
  let signAsync: jest.Mock<Promise<string>, [object, object?]>;

  beforeEach(() => {
    findCredentialsByEmail = jest
      .fn<Promise<UserCredentials | null>, [string]>()
      .mockResolvedValue(null);
    processLoginAttempt = jest
      .fn<Promise<LoginAttemptOutcome>, [string, () => Promise<boolean>]>()
      .mockImplementation(async (_id, verifyPassword) => {
        if (!(await verifyPassword())) return { kind: 'invalid' };
        return { kind: 'success', sessionId: 'session-2' };
      });
    signAsync = jest
      .fn<Promise<string>, [object, object?]>()
      .mockResolvedValue('token-1');

    const repository = {
      findCredentialsByEmail,
      processLoginAttempt,
    } as unknown as AuthRepository;
    const jwt = { signAsync } as unknown as JwtService;

    service = new AuthService(repository, jwt);
  });

  it('Given active credentials, When logging in, Then the lookup uses the email', async () => {
    findCredentialsByEmail.mockResolvedValue(credentials);

    await service.login(loginDto);

    expect(findCredentialsByEmail).toHaveBeenCalledWith(loginDto.email);
  });

  it('Given active credentials, When logging in, Then a session is created', async () => {
    findCredentialsByEmail.mockResolvedValue(credentials);

    await service.login(loginDto);

    expect(processLoginAttempt).toHaveBeenCalledWith(
      credentials.id,
      expect.any(Function),
    );
  });

  it('Given active credentials, When logging in, Then the JWT contains the session claims', async () => {
    findCredentialsByEmail.mockResolvedValue(credentials);

    await service.login(loginDto);

    expect(signAsync).toHaveBeenCalledWith(
      { sub: credentials.id, sid: 'session-2' },
      { expiresIn: SESSION_JWT_TTL_SECONDS },
    );
  });

  it('Given active credentials, When logging in, Then the result contains the user and the token', async () => {
    findCredentialsByEmail.mockResolvedValue(credentials);

    const result = await service.login(loginDto);

    expect(result).toMatchObject({
      user: {
        id: credentials.id,
        lastName: credentials.lastName,
        firstName: credentials.firstName,
        email: credentials.email,
        phoneNumber: credentials.phoneNumber,
        profession: credentials.profession,
        role: 'both',
      },
      session: { token: 'token-1' },
    });
  });

  it('Given active credentials, When logging in, Then the session expiry is in the future', async () => {
    findCredentialsByEmail.mockResolvedValue(credentials);

    const result = await service.login(loginDto);

    expect(result.session.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('Given a wrong password, When logging in, Then the credentials error is raised', async () => {
    findCredentialsByEmail.mockResolvedValue(credentials);

    const loggingIn = service.login({
      ...loginDto,
      password: 'MauvaisMotDePasse1',
    });

    await expect(loggingIn).rejects.toMatchObject({
      message: 'Invalid email or password',
    });
  });

  it('Given a wrong password, When logging in fails, Then no session is opened', async () => {
    findCredentialsByEmail.mockResolvedValue(credentials);

    await service
      .login({ ...loginDto, password: 'MauvaisMotDePasse1' })
      .catch(() => undefined);

    expect(signAsync).not.toHaveBeenCalled();
  });

  it('Given a wrong password, When logging in fails, Then no token is signed', async () => {
    findCredentialsByEmail.mockResolvedValue(credentials);

    await service
      .login({ ...loginDto, password: 'MauvaisMotDePasse1' })
      .catch(() => undefined);

    expect(signAsync).not.toHaveBeenCalled();
  });

  it('Given an unknown email, When logging in, Then the credentials error is raised', async () => {
    findCredentialsByEmail.mockResolvedValue(null);

    const loggingIn = service.login(loginDto);

    await expect(loggingIn).rejects.toMatchObject({
      message: 'Invalid email or password',
    });
  });

  it('Given an unknown email, When logging in fails, Then no session is opened', async () => {
    findCredentialsByEmail.mockResolvedValue(null);

    await service.login(loginDto).catch(() => undefined);

    expect(processLoginAttempt).not.toHaveBeenCalled();
  });

  it('Given an unknown email, When logging in fails, Then no token is signed', async () => {
    findCredentialsByEmail.mockResolvedValue(null);

    await service.login(loginDto).catch(() => undefined);

    expect(signAsync).not.toHaveBeenCalled();
  });

  it('Given a suspended account, When logging in with the correct password, Then the account is forbidden', async () => {
    findCredentialsByEmail.mockResolvedValue({
      ...credentials,
      isSuspended: true,
    });
    processLoginAttempt.mockResolvedValue({ kind: 'suspended' });

    const loggingIn = service.login(loginDto);

    await expect(loggingIn).rejects.toMatchObject({
      code: ErrorCode.ACCOUNT_SUSPENDED,
    });
  });

  it('Given a suspended account, When logging in with a wrong password, Then the credentials error is raised', async () => {
    findCredentialsByEmail.mockResolvedValue({
      ...credentials,
      isSuspended: true,
    });

    const loggingIn = service.login({
      ...loginDto,
      password: 'MauvaisMotDePasse1',
    });

    await expect(loggingIn).rejects.toMatchObject({
      code: ErrorCode.INVALID_CREDENTIALS,
    });
  });

  it('Given a suspended account, When logging in fails, Then no session is opened', async () => {
    findCredentialsByEmail.mockResolvedValue({
      ...credentials,
      isSuspended: true,
    });
    processLoginAttempt.mockResolvedValue({ kind: 'suspended' });

    await service.login(loginDto).catch(() => undefined);

    expect(signAsync).not.toHaveBeenCalled();
  });

  it('Given a suspended account, When logging in fails, Then no token is signed', async () => {
    findCredentialsByEmail.mockResolvedValue({
      ...credentials,
      isSuspended: true,
    });
    processLoginAttempt.mockResolvedValue({ kind: 'suspended' });

    await service.login(loginDto).catch(() => undefined);

    expect(signAsync).not.toHaveBeenCalled();
  });

  it('Given a locked account, When logging in even with the correct password, Then the account is locked', async () => {
    findCredentialsByEmail.mockResolvedValue(credentials);
    processLoginAttempt.mockResolvedValue({
      kind: 'locked',
      retryAfterSeconds: 600,
    });

    const loggingIn = service.login(loginDto);

    await expect(loggingIn).rejects.toMatchObject({
      code: ErrorCode.ACCOUNT_LOCKED,
      retryAfterSeconds: 600,
    });
  });

  it('Given a locked account, When logging in fails, Then no attempt is recorded', async () => {
    findCredentialsByEmail.mockResolvedValue(credentials);
    processLoginAttempt.mockResolvedValue({
      kind: 'locked',
      retryAfterSeconds: 600,
    });

    await service.login(loginDto).catch(() => undefined);

    expect(processLoginAttempt).toHaveBeenCalledTimes(1);
  });

  it('Given an unknown email, When logging in fails, Then the account lockout is never checked', async () => {
    findCredentialsByEmail.mockResolvedValue(null);

    await service.login(loginDto).catch(() => undefined);

    expect(processLoginAttempt).not.toHaveBeenCalled();
  });
});
