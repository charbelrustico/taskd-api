import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { PG_POOL } from '../../../../database/database.constants';
import { SESSION_IDLE_MS } from '../auth.constants';
import { EmailAlreadyUsedError } from '../errors/email-already-used.error';
import type {
  CreatedUserSession,
  CreateUserWithSessionInput,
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

  async recordFailedLoginAttempt(userId: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO identity.login_attempts (user_id) VALUES ($1)`,
      [userId],
    );
  }

  async findActiveSession(
    userId: string,
    sessionId: string,
  ): Promise<PublicUser | null> {
    const result = await this.pool.query<PublicUserRow>(
      `WITH active_session AS (
         SELECT s.id, s.login_attempt_id
         FROM identity.sessions s
         JOIN identity.login_attempts la ON la.id = s.login_attempt_id
         JOIN identity.users u ON u.id = la.user_id
         WHERE s.id = $1
           AND u.id = $2
           AND s.invalidated_at IS NULL
           AND s.last_activity_at > now() - ($3::double precision * interval '1 millisecond')
           AND u.is_suspended = false
       ),
       refreshed AS (
         UPDATE identity.sessions s
         SET last_activity_at = now()
         FROM active_session a
         WHERE s.id = a.id
         RETURNING s.id, s.login_attempt_id
       )
       SELECT
         u.id,
         u.last_name,
         u.first_name,
         u.email,
         u.phone_number,
         u.profession,
         EXISTS (
           SELECT 1 FROM identity.delegators d WHERE d.user_id = u.id
         ) AS is_delegator,
         EXISTS (
           SELECT 1 FROM identity.collaborators c WHERE c.user_id = u.id
         ) AS is_collaborator
       FROM refreshed r
       JOIN identity.login_attempts la ON la.id = r.login_attempt_id
       JOIN identity.users u ON u.id = la.user_id`,
      [sessionId, userId, SESSION_IDLE_MS],
    );

    const row = result.rows[0];

    return row ? mapPublicUser(row) : null;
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

  async createSession(userId: string): Promise<string> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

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

      return sessionResult.rows[0].id;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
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
