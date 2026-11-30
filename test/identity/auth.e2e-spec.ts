import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/configureApp';
import { PG_POOL } from '../../src/database/database.constants';

interface AuthResponse {
  user: {
    id: string;
    lastName: string;
    firstName: string;
    email: string;
    phoneNumber: string;
    profession: string;
    role: string;
  };
}

interface ErrorResponse {
  message: string;
}

describe('POST /api/v1/auth/register (e2e)', () => {
  let app: INestApplication;
  let pool: Pool;
  let server: Server;

  const email = `e2e.register.${randomUUID()}@example.com`;
  const payload = {
    lastName: '  Houngbo  ',
    firstName: 'Aïcha Marie',
    phoneNumber: '+2290197123456',
    email: email.toUpperCase(),
    profession: 'Développeuse front-end',
    password: 'Motdepasse2026',
    acceptCgu: true,
    role: 'both',
  };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    pool = app.get<Pool>(PG_POOL);
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    try {
      if (pool) {
        await deleteUserByEmail(pool, email);
      }
    } finally {
      if (app) {
        await app.close();
      }
    }
  });

  it('inscrit l’utilisateur, ses deux rôles et une session', async () => {
    const response = await request(server)
      .post('/api/v1/auth/register')
      .send(payload);

    expect(response.status).toBe(201);

    const body = response.body as AuthResponse;
    expect(body.user).toMatchObject({
      lastName: 'Houngbo',
      firstName: 'Aïcha Marie',
      phoneNumber: '+2290197123456',
      email,
      profession: 'Développeuse front-end',
      role: 'both',
    });
    expect(body.user.id).toEqual(expect.any(String));
    expect(body).not.toHaveProperty('session');

    const userRow = await pool.query<{
      first_name: string;
      phone_number: string;
      email: string;
      accept_cgu: boolean;
      username: string | null;
    }>(
      `SELECT first_name, phone_number, email, accept_cgu, username
       FROM identity.users WHERE id = $1`,
      [body.user.id],
    );
    expect(userRow.rows[0]).toMatchObject({
      first_name: 'Aïcha Marie',
      phone_number: '+2290197123456',
      email,
      accept_cgu: true,
      username: null,
    });

    const roles = await pool.query<{
      delegators: number;
      collaborators: number;
    }>(
      `SELECT
         (SELECT count(*)::int FROM identity.delegators WHERE user_id = $1) AS delegators,
         (SELECT count(*)::int FROM identity.collaborators WHERE user_id = $1) AS collaborators`,
      [body.user.id],
    );
    expect(roles.rows[0]).toEqual({ delegators: 1, collaborators: 1 });

    const traces = await pool.query<{ attempts: number; sessions: number }>(
      `SELECT
         (SELECT count(*)::int FROM identity.login_attempts WHERE user_id = $1) AS attempts,
         (SELECT count(*)::int FROM identity.sessions s
          JOIN identity.login_attempts la ON la.id = s.login_attempt_id
          WHERE la.user_id = $1) AS sessions`,
      [body.user.id],
    );
    expect(traces.rows[0]).toEqual({ attempts: 1, sessions: 1 });

    const session = await pool.query<{
      token_hash: string | null;
      invalidated_at: Date | null;
    }>(
      `SELECT s.token_hash, s.invalidated_at
       FROM identity.sessions s
       JOIN identity.login_attempts la ON la.id = s.login_attempt_id
       WHERE la.user_id = $1`,
      [body.user.id],
    );
    expect(session.rows[0].token_hash).toBeNull();
    expect(session.rows[0].invalidated_at).toBeNull();
  });

  it('pose un cookie de session HTTP-only', async () => {
    const response = await request(server)
      .post('/api/v1/auth/register')
      .send({ ...payload, email: `cookie.${randomUUID()}@example.com` });

    const cookies = response.get('Set-Cookie');
    const sessionCookie = cookies?.find((cookie) =>
      cookie.startsWith('taskd_session='),
    );
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain('HttpOnly');
    expect(sessionCookie).toContain('SameSite=Lax');
    expect(sessionCookie).toContain('Path=/');
    expect(sessionCookie).toContain('Max-Age=604800');

    const created = response.body as AuthResponse;
    await deleteUserByEmail(pool, created.user.email);
  });

  it('refuse une deuxième inscription avec le même email', async () => {
    const response = await request(server)
      .post('/api/v1/auth/register')
      .send(payload);

    expect(response.status).toBe(409);
    expect((response.body as ErrorResponse).message).toBe('Email already used');
  });
});

async function deleteUserByEmail(pool: Pool, email: string): Promise<void> {
  const found = await pool.query<{ id: string }>(
    'SELECT id FROM identity.users WHERE email = $1',
    [email],
  );
  const userId = found.rows[0]?.id;

  if (!userId) {
    return;
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query(
      `DELETE FROM identity.sessions
       WHERE login_attempt_id IN (
         SELECT id FROM identity.login_attempts WHERE user_id = $1
       )`,
      [userId],
    );
    await client.query(
      'DELETE FROM identity.login_attempts WHERE user_id = $1',
      [userId],
    );
    await client.query('DELETE FROM identity.delegators WHERE user_id = $1', [
      userId,
    ]);
    await client.query(
      'DELETE FROM identity.collaborators WHERE user_id = $1',
      [userId],
    );
    await client.query('DELETE FROM identity.users WHERE id = $1', [userId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
