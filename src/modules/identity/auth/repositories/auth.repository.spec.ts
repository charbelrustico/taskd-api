import type { Pool } from 'pg';
import { AuthRepository } from './auth.repository';

interface MockQueryResult {
  rows: Record<string, unknown>[];
  rowCount: number;
}

describe('US-05 AuthRepository processLoginAttempt', () => {
  let repository: AuthRepository;
  let query: jest.Mock<Promise<MockQueryResult>, [string, unknown[]?]>;
  let release: jest.Mock;
  let pool: Pool;
  let failedCount: number;
  let lastFailedAt: Date | null;
  let isSuspended: boolean;

  beforeEach(() => {
    failedCount = 0;
    lastFailedAt = null;
    isSuspended = false;
    release = jest.fn();
    query = jest.fn<Promise<MockQueryResult>, [string, unknown[]?]>((sql) => {
      if (sql.includes('SELECT is_suspended')) {
        return Promise.resolve({
          rows: [{ is_suspended: isSuspended }],
          rowCount: 1,
        });
      }
      if (sql.includes('failed_count')) {
        return Promise.resolve({
          rows: [
            {
              failed_count: failedCount,
              last_failed_at: lastFailedAt,
              checked_at: new Date(),
            },
          ],
          rowCount: 1,
        });
      }
      if (sql.includes('INSERT INTO identity.login_attempts')) {
        return Promise.resolve({
          rows: [{ id: 'attempt-1' }],
          rowCount: 1,
        });
      }
      if (sql.includes('INSERT INTO identity.sessions')) {
        return Promise.resolve({
          rows: [{ id: 'session-1' }],
          rowCount: 1,
        });
      }
      return Promise.resolve({ rows: [], rowCount: 1 });
    });
    pool = {
      connect: jest.fn().mockResolvedValue({ query, release }),
    } as unknown as Pool;
    repository = new AuthRepository(pool);
  });

  it('Given a locked account, When a login attempt is processed, Then verification and session creation are skipped', async () => {
    failedCount = 5;
    lastFailedAt = new Date();
    const verifyPassword = jest.fn().mockResolvedValue(true);

    const outcome = await repository.processLoginAttempt(
      'user-1',
      verifyPassword,
    );

    expect({
      outcome,
      passwordVerificationCalls: verifyPassword.mock.calls.length,
      lockQueryParameters: query.mock.calls.find(([sql]) =>
        String(sql).includes('FOR UPDATE'),
      )?.[1],
      loginAttemptInserts: query.mock.calls.filter(([sql]) =>
        String(sql).includes('INSERT INTO identity.login_attempts'),
      ).length,
      lastQuery: query.mock.calls[query.mock.calls.length - 1]?.[0],
      releaseCalls: release.mock.calls.length,
    }).toEqual({
      outcome: { kind: 'locked', retryAfterSeconds: 900 },
      passwordVerificationCalls: 0,
      lockQueryParameters: ['user-1'],
      loginAttemptInserts: 0,
      lastQuery: 'COMMIT',
      releaseCalls: 1,
    });
  });

  it('Given an invalid password, When a login attempt is processed, Then the attempt is recorded without a session', async () => {
    const verifyPassword = jest.fn().mockResolvedValue(false);

    const outcome = await repository.processLoginAttempt(
      'user-1',
      verifyPassword,
    );

    expect({
      outcome,
      loginAttemptInserts: query.mock.calls.filter(([sql]) =>
        String(sql).includes('INSERT INTO identity.login_attempts'),
      ).length,
      sessionInserts: query.mock.calls.filter(([sql]) =>
        String(sql).includes('INSERT INTO identity.sessions'),
      ).length,
    }).toEqual({
      outcome: { kind: 'invalid' },
      loginAttemptInserts: 1,
      sessionInserts: 0,
    });
  });

  it('Given a valid active account, When a login attempt is processed, Then a session is created atomically', async () => {
    const outcome = await repository.processLoginAttempt(
      'user-1',
      jest.fn().mockResolvedValue(true),
    );

    const loginAttemptInsertIndex = query.mock.calls.findIndex(([sql]) =>
      String(sql).includes('INSERT INTO identity.login_attempts'),
    );
    const sessionInsertIndex = query.mock.calls.findIndex(([sql]) =>
      String(sql).includes('INSERT INTO identity.sessions'),
    );

    expect({
      outcome,
      transactionStarted: query.mock.calls[0]?.[0] === 'BEGIN',
      transactionCommitted:
        query.mock.calls[query.mock.calls.length - 1]?.[0] === 'COMMIT',
      sessionCreatedAfterAttempt: sessionInsertIndex > loginAttemptInsertIndex,
    }).toEqual({
      outcome: { kind: 'success', sessionId: 'session-1' },
      transactionStarted: true,
      transactionCommitted: true,
      sessionCreatedAfterAttempt: true,
    });
  });

  it('Given a suspended account, When a valid password is supplied, Then no session is created', async () => {
    isSuspended = true;

    const outcome = await repository.processLoginAttempt(
      'user-1',
      jest.fn().mockResolvedValue(true),
    );

    expect({
      outcome,
      sessionInserts: query.mock.calls.filter(([sql]) =>
        String(sql).includes('INSERT INTO identity.sessions'),
      ).length,
    }).toEqual({
      outcome: { kind: 'suspended' },
      sessionInserts: 0,
    });
  });
});
