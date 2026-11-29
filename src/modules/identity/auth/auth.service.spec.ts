import { ConflictException, UnauthorizedException } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import { hash, verify } from '@node-rs/argon2';
import { SESSION_JWT_TTL_SECONDS } from './auth.constants';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { EmailAlreadyUsedError } from './errors/email-already-used.error';
import type { AuthRepository } from './repositories/auth.repository';
import type {
  CreatedUserSession,
  CreateUserWithSessionInput,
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

describe('AuthService', () => {
  let service: AuthService;
  let credentials: UserCredentials;
  let createUserWithSession: jest.Mock<
    Promise<CreatedUserSession>,
    [CreateUserWithSessionInput]
  >;
  let findCredentialsByEmail: jest.Mock<
    Promise<UserCredentials | null>,
    [string]
  >;
  let recordFailedLoginAttempt: jest.Mock<Promise<void>, [string]>;
  let createSession: jest.Mock<Promise<string>, [string]>;
  let signAsync: jest.Mock<Promise<string>, [object, object?]>;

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

  beforeEach(() => {
    createUserWithSession = jest
      .fn<Promise<CreatedUserSession>, [CreateUserWithSessionInput]>()
      .mockResolvedValue({ userId: 'user-1', sessionId: 'session-1' });
    findCredentialsByEmail = jest
      .fn<Promise<UserCredentials | null>, [string]>()
      .mockResolvedValue(null);
    recordFailedLoginAttempt = jest
      .fn<Promise<void>, [string]>()
      .mockResolvedValue(undefined);
    createSession = jest
      .fn<Promise<string>, [string]>()
      .mockResolvedValue('session-2');
    signAsync = jest
      .fn<Promise<string>, [object, object?]>()
      .mockResolvedValue('token-1');

    const repository = {
      createUserWithSession,
      findCredentialsByEmail,
      recordFailedLoginAttempt,
      createSession,
    } as unknown as AuthRepository;
    const jwt = { signAsync } as unknown as JwtService;

    service = new AuthService(repository, jwt);
  });

  it('hache le mot de passe, crée la session et signe le jeton', async () => {
    const result = await service.register(registerDto);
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
    expect(input).not.toHaveProperty('termsVersion');
    expect(input).not.toHaveProperty('sessionExpiresAt');
    expect(input.passwordHash).not.toBe(registerDto.password);
    await expect(
      verify(input.passwordHash, registerDto.password),
    ).resolves.toBe(true);

    expect(signAsync).toHaveBeenCalledWith(
      { sub: 'user-1', sid: 'session-1' },
      { expiresIn: SESSION_JWT_TTL_SECONDS },
    );
    expect(result.session.expiresAt).toBeInstanceOf(Date);
    expect(result.session.expiresAt.getTime()).toBeGreaterThan(Date.now());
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

  it('traduit un email déjà utilisé en 409', async () => {
    createUserWithSession.mockRejectedValue(new EmailAlreadyUsedError());

    await expect(service.register(registerDto)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(signAsync).not.toHaveBeenCalled();
  });

  it('laisse remonter les autres erreurs', async () => {
    const error = new Error('database down');
    createUserWithSession.mockRejectedValue(error);

    await expect(service.register(registerDto)).rejects.toBe(error);
    expect(signAsync).not.toHaveBeenCalled();
  });

  it('connecte un utilisateur actif et ouvre une session', async () => {
    findCredentialsByEmail.mockResolvedValue(credentials);

    const result = await service.login(loginDto);

    expect(findCredentialsByEmail).toHaveBeenCalledWith(loginDto.email);
    expect(createSession).toHaveBeenCalledWith(credentials.id);
    expect(recordFailedLoginAttempt).not.toHaveBeenCalled();
    expect(signAsync).toHaveBeenCalledWith(
      { sub: credentials.id, sid: 'session-2' },
      { expiresIn: SESSION_JWT_TTL_SECONDS },
    );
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
    expect(result.session.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('enregistre un échec pour un mot de passe incorrect sans ouvrir de session', async () => {
    findCredentialsByEmail.mockResolvedValue(credentials);

    await expect(
      service.login({ ...loginDto, password: 'MauvaisMotDePasse1' }),
    ).rejects.toMatchObject({
      message: 'Invalid email or password',
    });
    expect(recordFailedLoginAttempt).toHaveBeenCalledWith(credentials.id);
    expect(createSession).not.toHaveBeenCalled();
    expect(signAsync).not.toHaveBeenCalled();
  });

  it('refuse un email inconnu sans tentative enregistrée ni session', async () => {
    findCredentialsByEmail.mockResolvedValue(null);

    await expect(service.login(loginDto)).rejects.toMatchObject({
      message: 'Invalid email or password',
    });
    expect(recordFailedLoginAttempt).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
    expect(signAsync).not.toHaveBeenCalled();
  });

  it('enregistre un échec et refuse un compte suspendu', async () => {
    findCredentialsByEmail.mockResolvedValue({
      ...credentials,
      isSuspended: true,
    });

    await expect(service.login(loginDto)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(recordFailedLoginAttempt).toHaveBeenCalledWith(credentials.id);
    expect(createSession).not.toHaveBeenCalled();
    expect(signAsync).not.toHaveBeenCalled();
  });
});
