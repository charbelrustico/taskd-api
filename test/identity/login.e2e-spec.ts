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
  code: string;
  message: string;
  retryAfterSeconds: number | null;
}

describe('POST /api/v1/auth/login (e2e)', () => {
  let app: INestApplication;
  let pool: Pool;
  let server: Server;
  let userId: string;
  let sessionCookie: string | undefined;
  let activeSessionId: string;

  const email = `e2e.login.${randomUUID()}@example.com`;
  const registerPayload = {
    lastName: 'Houngbo',
    firstName: 'Aïcha Marie',
    phoneNumber: '+2290197123456',
    email: email.toUpperCase(),
    profession: 'Développeuse front-end',
    password: 'Motdepasse2026',
    acceptCgu: true,
    role: 'collaborator',
  };
  const loginPayload = {
    email: registerPayload.email,
    password: registerPayload.password,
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

    const registration = await request(server)
      .post('/api/v1/auth/register')
      .send(registerPayload);

    expect(registration.status).toBe(201);
    userId = (registration.body as AuthResponse).user.id;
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

  it('connecte l’utilisateur, ouvre une session et pose le cookie', async () => {
    const response = await request(server)
      .post('/api/v1/auth/login')
      .send(loginPayload);

    expect(response.status).toBe(200);

    const body = response.body as AuthResponse;
    expect(body.user).toMatchObject({
      lastName: registerPayload.lastName,
      firstName: registerPayload.firstName,
      phoneNumber: registerPayload.phoneNumber,
      email,
      profession: registerPayload.profession,
      role: 'collaborator',
    });
    expect(body.user.id).toEqual(userId);
    expect(body).not.toHaveProperty('session');

    sessionCookie = response
      .get('Set-Cookie')
      ?.find((cookie) => cookie.startsWith('taskd_session='));
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain('HttpOnly');
    expect(sessionCookie).toContain('SameSite=Lax');
    expect(sessionCookie).toContain('Path=/');
    expect(sessionCookie).toContain('Max-Age=604800');

    const session = await pool.query<{ id: string; token_hash: string | null }>(
      `SELECT s.id, s.token_hash
       FROM identity.sessions s
       JOIN identity.login_attempts la ON la.id = s.login_attempt_id
       WHERE la.user_id = $1 ORDER BY s.created_at DESC LIMIT 1`,
      [userId],
    );
    activeSessionId = session.rows[0].id;
    expect(session.rows[0].token_hash).toBeNull();
  });

  it('enregistre l’échec d’un mot de passe incorrect sans nouvelle session', async () => {
    const attemptsBefore = await countAttempts(pool, userId);
    const sessionsBefore = await countSessions(pool, userId);

    const response = await request(server)
      .post('/api/v1/auth/login')
      .send({ ...loginPayload, password: 'MauvaisMotDePasse1' });

    expect(response.status).toBe(401);
    expect((response.body as ErrorResponse).message).toBe(
      'Invalid email or password',
    );
    expect(response.get('Set-Cookie')).toBeUndefined();
    expect(await countAttempts(pool, userId)).toBe(attemptsBefore + 1);
    expect(await countSessions(pool, userId)).toBe(sessionsBefore);
  });

  it('n’enregistre aucune tentative pour un email inconnu', async () => {
    const attemptsBefore = await countAttempts(pool, userId);
    const sessionsBefore = await countSessions(pool, userId);

    const response = await request(server)
      .post('/api/v1/auth/login')
      .send({
        ...loginPayload,
        email: `inconnu.${randomUUID()}@example.com`,
      });

    expect(response.status).toBe(401);
    expect((response.body as ErrorResponse).message).toBe(
      'Invalid email or password',
    );
    expect(response.get('Set-Cookie')).toBeUndefined();
    expect(await countAttempts(pool, userId)).toBe(attemptsBefore);
    expect(await countSessions(pool, userId)).toBe(sessionsBefore);
  });

  it('expose le rôle sur /me et refuse une session inactive depuis plus de 7 jours', async () => {
    const me = await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', sessionCookie!);

    expect(me.status).toBe(200);
    expect((me.body as AuthResponse).user.role).toBe('collaborator');

    const refreshed = await pool.query<{ last_activity_at: Date }>(
      `SELECT last_activity_at FROM identity.sessions WHERE id = $1`,
      [activeSessionId],
    );
    expect(refreshed.rows[0].last_activity_at.getTime()).toBeGreaterThan(
      Date.now() - 60_000,
    );

    await pool.query(
      `UPDATE identity.sessions
       SET last_activity_at = now() - interval '8 days'
       WHERE id = $1`,
      [activeSessionId],
    );

    const stale = await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', sessionCookie!);
    expect(stale.status).toBe(401);
  });

  it('invalide la session côté serveur à la déconnexion', async () => {
    const login = await request(server)
      .post('/api/v1/auth/login')
      .send(loginPayload);
    expect(login.status).toBe(200);

    const logoutCookie = login
      .get('Set-Cookie')
      ?.find((cookie) => cookie.startsWith('taskd_session='));
    expect(logoutCookie).toBeDefined();

    const logout = await request(server)
      .post('/api/v1/auth/logout')
      .set('Cookie', logoutCookie!);
    expect(logout.status).toBe(204);

    const session = await pool.query<{ invalidated_at: Date | null }>(
      `SELECT s.invalidated_at
       FROM identity.sessions s
       JOIN identity.login_attempts la ON la.id = s.login_attempt_id
       WHERE la.user_id = $1 ORDER BY s.created_at DESC LIMIT 1`,
      [userId],
    );
    expect(session.rows[0].invalidated_at).not.toBeNull();

    const me = await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', logoutCookie!);
    expect(me.status).toBe(401);
  });

  it('refuse un compte suspendu après un mot de passe correct, sans enregistrer d’échec', async () => {
    await pool.query(
      'UPDATE identity.users SET is_suspended = true WHERE id = $1',
      [userId],
    );

    const attemptsBefore = await countAttempts(pool, userId);
    const sessionsBefore = await countSessions(pool, userId);

    const response = await request(server)
      .post('/api/v1/auth/login')
      .send(loginPayload);

    expect(response.status).toBe(403);
    expect((response.body as ErrorResponse).code).toBe('ACCOUNT_SUSPENDED');
    expect(response.get('Set-Cookie')).toBeUndefined();
    expect(await countAttempts(pool, userId)).toBe(attemptsBefore);
    expect(await countSessions(pool, userId)).toBe(sessionsBefore);
  });
});

async function countAttempts(pool: Pool, userId: string): Promise<number> {
  const result = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM identity.login_attempts WHERE user_id = $1`,
    [userId],
  );

  return result.rows[0].count;
}

async function countSessions(pool: Pool, userId: string): Promise<number> {
  const result = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count
     FROM identity.sessions s
     JOIN identity.login_attempts la ON la.id = s.login_attempt_id
     WHERE la.user_id = $1`,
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
