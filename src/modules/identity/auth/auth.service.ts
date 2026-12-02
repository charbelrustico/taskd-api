import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash, verify } from '@node-rs/argon2';
import type { Options } from '@node-rs/argon2';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode, FieldErrorCode } from '../../../common/errors/error-codes';
import {
  DUMMY_PASSWORD_HASH,
  SESSION_IDLE_MS,
  SESSION_JWT_TTL_SECONDS,
} from './auth.constants';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { EmailAlreadyUsedError } from './errors/email-already-used.error';
import { AuthRepository } from './repositories/auth.repository';
import type {
  AuthResult,
  CreatedUserSession,
  PublicUser,
} from './types/registration';
import type { SessionTokenPayload } from './types/session';

const ARGON2_OPTIONS = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} satisfies Options;

@Injectable()
export class AuthService {
  constructor(
    private readonly repository: AuthRepository,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResult> {
    const passwordHash = await hash(dto.password, ARGON2_OPTIONS);
    const expiresAt = new Date(Date.now() + SESSION_IDLE_MS);

    let created: CreatedUserSession;

    try {
      created = await this.repository.createUserWithSession({
        lastName: dto.lastName,
        firstName: dto.firstName,
        email: dto.email,
        phoneNumber: dto.phoneNumber,
        profession: dto.profession,
        passwordHash,
        acceptCgu: dto.acceptCgu,
        role: dto.role,
      });
    } catch (error) {
      if (error instanceof EmailAlreadyUsedError) {
        throw new AppException({
          statusCode: 409,
          code: ErrorCode.EMAIL_ALREADY_USED,
          message: 'Email already used',
          fieldErrors: {
            email: { code: FieldErrorCode.EMAIL_ALREADY_USED },
          },
        });
      }

      throw error;
    }

    const token = await this.signSession(created.userId, created.sessionId);

    const user: PublicUser = {
      id: created.userId,
      lastName: dto.lastName,
      firstName: dto.firstName,
      email: dto.email,
      phoneNumber: dto.phoneNumber,
      profession: dto.profession,
      role: dto.role,
    };

    return { user, session: { token, expiresAt } };
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const credentials = await this.repository.findCredentialsByEmail(dto.email);

    if (!credentials) {
      // Vérification factice pour conserver un temps de réponse comparable.
      await verify(DUMMY_PASSWORD_HASH, dto.password);

      throw invalidCredentials();
    }

    const outcome = await this.repository.processLoginAttempt(
      credentials.id,
      () => verify(credentials.passwordHash, dto.password),
    );

    if (outcome.kind === 'locked') {
      throw new AppException({
        statusCode: 423,
        code: ErrorCode.ACCOUNT_LOCKED,
        message: 'Account temporarily locked',
        retryAfterSeconds: outcome.retryAfterSeconds,
      });
    }

    if (outcome.kind === 'invalid') {
      throw invalidCredentials();
    }

    if (outcome.kind === 'suspended') {
      throw new AppException({
        statusCode: 403,
        code: ErrorCode.ACCOUNT_SUSPENDED,
        message: 'Account suspended',
      });
    }

    const expiresAt = new Date(Date.now() + SESSION_IDLE_MS);
    const token = await this.signSession(credentials.id, outcome.sessionId);

    return {
      user: {
        id: credentials.id,
        lastName: credentials.lastName,
        firstName: credentials.firstName,
        email: credentials.email,
        phoneNumber: credentials.phoneNumber,
        profession: credentials.profession,
        role: credentials.role,
      },
      session: { token, expiresAt },
    };
  }

  async logout(sessionId: string): Promise<void> {
    await this.repository.revokeSession(sessionId);
  }

  private signSession(userId: string, sessionId: string): Promise<string> {
    const payload: SessionTokenPayload = { sub: userId, sid: sessionId };

    return this.jwt.signAsync(payload, {
      expiresIn: SESSION_JWT_TTL_SECONDS,
    });
  }
}

function invalidCredentials(): AppException {
  return new AppException({
    statusCode: 401,
    code: ErrorCode.INVALID_CREDENTIALS,
    message: 'Invalid email or password',
  });
}
