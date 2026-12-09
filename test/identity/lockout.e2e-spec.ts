import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/configureApp';
import { PG_POOL } from '../../src/database/database.constants';

interface ErrorResponse {
  code: string;
  retryAfterSeconds: number | null;
}

describe('RG-08 verrouillage de connexion (e2e)', () => {
  let app: INestApplication;
  let pool: Pool;
  let server: Server;
  let userId: string;

  const email = `e2e.lockout.${randomUUID()}@example.com`;
  const password = 'Motdepasse2026';
  const registerPayload = {
    lastName: 'Houngbo',
    firstName: 'Aïcha Marie',
    phoneNumber: '+2290197123456',
    email,
    profession: 'Développeuse front-end',
    password,
    acceptCgu: true,
    role: 'collaborator',
  };
  const loginPayload = { email, password };
  const wrongLoginPayload = { email, password: 'MauvaisMotDePasse1' };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    pool = app.get<Pool>(PG_POOL);
    server = app.getHttpServer() as Server;

    const registration = await request(server)
      .post('/api/v1/auth/register')
      .send(registerPayload);

    expect(registration.status).toBe(201);
    userId = (registration.body as { user: { id: string } }).user.id;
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

  it('bloque la sixième tentative même avec le bon mot de passe', async () => {
    for (let index = 0; index < 5; index += 1) {
      const failed = await request(server)
        .post('/api/v1/auth/login')
        .send(wrongLoginPayload);

      expect(failed.status).toBe(401);
    }

    const attemptsBefore = await countAttempts(pool, userId);
    const blocked = await request(server)
      .post('/api/v1/auth/login')
      .send(loginPayload);

    expect(blocked.status).toBe(423);
    expect((blocked.body as ErrorResponse).code).toBe('ACCOUNT_LOCKED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect((blocked.body as ErrorResponse).retryAfterSeconds).toBeGreaterThan(
      0,
    );
    expect(blocked.get('Set-Cookie')).toBeUndefined();
    expect(await countAttempts(pool, userId)).toBe(attemptsBefore);
  });

  it('autorise à nouveau après quinze minutes', async () => {
    await pool.query(
      `UPDATE identity.login_attempts
       SET attempted_at = now() - interval '16 minutes'
       WHERE user_id = $1
         AND id NOT IN (
           SELECT login_attempt_id FROM identity.sessions
         )`,
      [userId],
    );

    const response = await request(server)
      .post('/api/v1/auth/login')
      .send(loginPayload);

    expect(response.status).toBe(200);
  });
});

async function countAttempts(pool: Pool, userId: string): Promise<number> {
  const result = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM identity.login_attempts WHERE user_id = $1`,
    [userId],
  );

  return result.rows[0].count;
}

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
