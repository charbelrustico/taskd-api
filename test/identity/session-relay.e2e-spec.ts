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
  user: { id: string; role: string };
}

describe('US-FRONT-01 Parcours de session consommable par le front (e2e)', () => {
  let app: INestApplication;
  let pool: Pool;
  let server: Server;
  let sessionCookie: string;

  const email = `front.${randomUUID()}@example.com`;
  const registration = {
    lastName: 'Houngbo',
    firstName: 'Aïcha',
    phoneNumber: '+2290197123456',
    email,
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
      await deleteUserByEmail(pool, email);
    } finally {
      await app.close();
    }
  });

  it('Given un compte inscrit, When le front relaie le cookie API, Then /me expose le rôle', async () => {
    const response = await request(server)
      .post('/api/v1/auth/register')
      .send(registration);

    sessionCookie =
      response
        .get('Set-Cookie')
        ?.find((cookie) => cookie.startsWith('taskd_session=')) ?? '';

    const me = await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', sessionCookie);

    expect((me.body as AuthResponse).user.role).toBe('both');
  });

  it('Given une session active, When le front appelle logout, Then /me refuse le cookie', async () => {
    await request(server)
      .post('/api/v1/auth/logout')
      .set('Cookie', sessionCookie);

    const me = await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', sessionCookie);

    expect(me.status).toBe(401);
  });
});

async function deleteUserByEmail(pool: Pool, email: string): Promise<void> {
  const found = await pool.query<{ id: string }>(
    'SELECT id FROM identity.users WHERE email = $1',
    [email],
  );
  const userId = found.rows[0]?.id;

  if (!userId) return;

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
