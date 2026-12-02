import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { PG_POOL } from '../../../../database/database.constants';
import {
  LOGIN_LOCKOUT_MS,
  LOGIN_MAX_FAILED_ATTEMPTS,
  LOGIN_WINDOW_MS,
  SESSION_IDLE_MS,
} from '../auth.constants';
import { EmailAlreadyUsedError } from '../errors/email-already-used.error';
import type {
  ActiveSession,
  CreatedUserSession,
  CreateUserWithSessionInput,
  LoginLockoutStatus,
  LoginAttemptOutcome,
  PublicUser,
  UserCredentials,
  UserRole,
} from '../types/registration';

@Injectable()
export class AuthRepository {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async createUserWithSession(
    input: CreateUserWithSessionInput,
  ): Promise<CreatedUserSession> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const userResult = await client.query<{ id: string }>(
        `INSERT INTO identity.users (
           last_name,
           first_name,
           profession,
           phone_number,
           email,
           password_hash,
           accept_cgu
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          input.lastName,
          input.firstName,
          input.profession,
          input.phoneNumber,
          input.email,
          input.passwordHash,
          input.acceptCgu,
        ],
      );

      const userId = userResult.rows[0].id;

      if (input.role === 'delegator' || input.role === 'both') {
        await client.query(
          `INSERT INTO identity.delegators (user_id) VALUES ($1)`,
          [userId],
        );
      }

      if (input.role === 'collaborator' || input.role === 'both') {
        await client.query(
          `INSERT INTO identity.collaborators (user_id) VALUES ($1)`,
          [userId],
        );
      }

      const attemptResult = await client.query<{ id: string }>(
        `INSERT INTO identity.login_attempts (user_id) VALUES ($1) RETURNING id`,
        [userId],
      );

      const sessionResult = await client.query<{ id: string }>(
        `INSERT INTO identity.sessions (login_attempt_id, token_hash)
         VALUES ($1, NULL)
         RETURNING id`,
        [attemptResult.rows[0].id],
      );

      await client.query('COMMIT');

      return {
        userId,
        sessionId: sessionResult.rows[0].id,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);

      if (isEmailAlreadyUsedError(error)) {
        throw new EmailAlreadyUsedError();
      }

      throw error;
    } finally {
      client.release();
    }
  }

  async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    const result = await this.pool.query<CredentialsRow>(
      `SELECT
         u.id,
         u.last_name,
         u.first_name,
         u.email,
         u.phone_number,
         u.profession,
         u.password_hash,
         u.is_suspended,
         EXISTS (
           SELECT 1 FROM identity.delegators d WHERE d.user_id = u.id
         ) AS is_delegator,
         EXISTS (
           SELECT 1 FROM identity.collaborators c WHERE c.user_id = u.id
         ) AS is_collaborator
       FROM identity.users u
       WHERE u.email = $1`,
      [email],
    );

    const row = result.rows[0];

    if (!row) {
      return null;
    }

    return {
      ...mapPublicUser(row),
      passwordHash: row.password_hash,
      isSuspended: row.is_suspended,
    };
  }

  async processLoginAttempt(
    userId: string,
    verifyPassword: () => Promise<boolean>,
  ): Promise<LoginAttemptOutcome> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      const userResult = await client.query<{ is_suspended: boolean }>(
        'SELECT is_suspended FROM identity.users WHERE id = $1 FOR UPDATE',
        [userId],
      );
      if (!userResult.rows[0]) {
        await client.query('COMMIT');
        return { kind: 'invalid' };
      }

      const stateResult = await client.query<LockoutRow>(buildLockoutQuery(), [
        userId,
        LOGIN_WINDOW_MS,
      ]);
      const state = mapLockoutStatus(
        stateResult.rows[0].failed_count,
        stateResult.rows[0].last_failed_at,
        stateResult.rows[0].checked_at,
      );

      if (state.isLocked) {
        await client.query('COMMIT');
        return {
          kind: 'locked',
          retryAfterSeconds: state.retryAfterSeconds,
        };
      }

      if (!(await verifyPassword())) {
        await client.query(
          'INSERT INTO identity.login_attempts (user_id) VALUES ($1)',
          [userId],
        );
        await client.query('COMMIT');
        return { kind: 'invalid' };
      }

      if (userResult.rows[0].is_suspended) {
        await client.query('COMMIT');
        return { kind: 'suspended' };
      }

      const attemptResult = await client.query<{ id: string }>(
        `INSERT INTO identity.login_attempts (user_id)
         VALUES ($1) RETURNING id`,
        [userId],
      );
      const sessionResult = await client.query<{ id: string }>(
        `INSERT INTO identity.sessions (login_attempt_id, token_hash)
         VALUES ($1, NULL) RETURNING id`,
        [attemptResult.rows[0].id],
      );

      await client.query('COMMIT');
      return { kind: 'success', sessionId: sessionResult.rows[0].id };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async findActiveSession(
    userId: string,
    sessionId: string,
  ): Promise<ActiveSession | null> {
    const result = await this.pool.query<
      PublicUserRow & { is_suspended: boolean }
    >(
      `SELECT
         u.id,
         u.last_name,
         u.first_name,
         u.email,
         u.phone_number,
         u.profession,
         u.is_suspended,
         EXISTS (
           SELECT 1 FROM identity.delegators d WHERE d.user_id = u.id
         ) AS is_delegator,
         EXISTS (
           SELECT 1 FROM identity.collaborators c WHERE c.user_id = u.id
         ) AS is_collaborator
       FROM identity.sessions s
       JOIN identity.login_attempts la ON la.id = s.login_attempt_id
       JOIN identity.users u ON u.id = la.user_id
       WHERE s.id = $1
         AND u.id = $2
         AND s.invalidated_at IS NULL
         AND s.last_activity_at > now() - ($3::double precision * interval '1 millisecond')`,
      [sessionId, userId, SESSION_IDLE_MS],
    );

    const row = result.rows[0];

    return row
      ? {
          user: mapPublicUser(row),
          isSuspended: row.is_suspended,
        }
      : null;
  }

  async touchSession(sessionId: string): Promise<void> {
    await this.pool.query(
      `UPDATE identity.sessions
       SET last_activity_at = now()
       WHERE id = $1
         AND invalidated_at IS NULL`,
      [sessionId],
    );
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.pool.query(
      `UPDATE identity.sessions
       SET invalidated_at = now()
       WHERE id = $1
         AND invalidated_at IS NULL`,
      [sessionId],
    );
  }
}

interface RoleFlags {
  is_delegator: boolean;
  is_collaborator: boolean;
}

interface PublicUserRow extends RoleFlags {
  id: string;
  last_name: string;
  first_name: string;
  email: string;
  phone_number: string;
  profession: string;
}

interface CredentialsRow extends PublicUserRow {
  password_hash: string;
  is_suspended: boolean;
}

interface LockoutRow {
  failed_count: number;
  last_failed_at: Date | null;
  checked_at: Date;
}

function buildLockoutQuery(): string {
  return `WITH last_success AS (
    SELECT max(la.attempted_at) AS at
    FROM identity.login_attempts la
    JOIN identity.sessions s ON s.login_attempt_id = la.id
    WHERE la.user_id = $1
  )
  SELECT
    count(*)::int AS failed_count,
    max(la.attempted_at) AS last_failed_at,
    now() AS checked_at
  FROM identity.login_attempts la
  WHERE la.user_id = $1
    AND la.attempted_at > now() - ($2::double precision * interval '1 millisecond')
    AND la.attempted_at > COALESCE((SELECT at FROM last_success), '-infinity'::timestamptz)
    AND NOT EXISTS (
      SELECT 1 FROM identity.sessions s WHERE s.login_attempt_id = la.id
    )`;
}

function mapLockoutStatus(
  failedCount: number,
  lastFailedAt: Date | null,
  checkedAt: Date,
): LoginLockoutStatus {
  const lockedUntil =
    lastFailedAt === null
      ? null
      : new Date(lastFailedAt.getTime() + LOGIN_LOCKOUT_MS);
  const isLocked =
    failedCount >= LOGIN_MAX_FAILED_ATTEMPTS &&
    lockedUntil !== null &&
    lockedUntil.getTime() > checkedAt.getTime();
  const retryAfterSeconds = isLocked
    ? Math.max(
        1,
        Math.ceil((lockedUntil.getTime() - checkedAt.getTime()) / 1000),
      )
    : 0;

  return {
    isLocked,
    failedCount,
    lastFailedAt,
    lockedUntil,
    retryAfterSeconds,
  };
}

function mapPublicUser(row: PublicUserRow): PublicUser {
  return {
    id: row.id,
    lastName: row.last_name,
    firstName: row.first_name,
    email: row.email,
    phoneNumber: row.phone_number,
    profession: row.profession,
    role: mapRole(row.is_delegator, row.is_collaborator),
  };
}

function mapRole(isDelegator: boolean, isCollaborator: boolean): UserRole {
  if (isDelegator && isCollaborator) {
    return 'both';
  }

  if (isDelegator) {
    return 'delegator';
  }

  if (isCollaborator) {
    return 'collaborator';
  }

  return 'none';
}

function isEmailAlreadyUsedError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505' &&
    'constraint' in error &&
    error.constraint === 'uq_users_email'
  );
}
