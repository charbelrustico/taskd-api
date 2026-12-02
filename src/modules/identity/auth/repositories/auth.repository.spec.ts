import type { Pool } from 'pg';
import { AuthRepository } from './auth.repository';

interface MockQueryResult {
  rows: Record<string, unknown>[];
  rowCount: number;
}

describe('AuthRepository processLoginAttempt', () => {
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

  it('serializes attempts and skips password verification while locked', async () => {
    failedCount = 5;
    lastFailedAt = new Date();
    const verifyPassword = jest.fn().mockResolvedValue(true);

    const outcome = await repository.processLoginAttempt(
      'user-1',
      verifyPassword,
    );

    expect(outcome).toMatchObject({ kind: 'locked' });
    expect(verifyPassword).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledWith(expect.stringContaining('FOR UPDATE'), [
      'user-1',
    ]);
    expect(
      query.mock.calls.some(([sql]) =>
        String(sql).includes('INSERT INTO identity.login_attempts'),
      ),
    ).toBe(false);
    expect(query).toHaveBeenLastCalledWith('COMMIT');
    expect(release).toHaveBeenCalled();
  });

  it('records a failed password attempt without creating a session', async () => {
    const outcome = await repository.processLoginAttempt(
      'user-1',
      jest.fn().mockResolvedValue(false),
    );

    expect(outcome).toEqual({ kind: 'invalid' });
    expect(
      query.mock.calls.filter(([sql]) =>
        String(sql).includes('INSERT INTO identity.login_attempts'),
      ),
    ).toHaveLength(1);
    expect(
      query.mock.calls.some(([sql]) =>
        String(sql).includes('INSERT INTO identity.sessions'),
      ),
    ).toBe(false);
  });

  it('creates a session atomically for a valid active account', async () => {
    const outcome = await repository.processLoginAttempt(
      'user-1',
      jest.fn().mockResolvedValue(true),
    );

    expect(outcome).toEqual({ kind: 'success', sessionId: 'session-1' });
    expect(query.mock.calls[0][0]).toBe('BEGIN');
    expect(query.mock.calls[query.mock.calls.length - 1]?.[0]).toBe('COMMIT');
    expect(
      query.mock.calls.findIndex(([sql]) =>
        String(sql).includes('INSERT INTO identity.sessions'),
      ),
    ).toBeGreaterThan(
      query.mock.calls.findIndex(([sql]) =>
        String(sql).includes('INSERT INTO identity.login_attempts'),
      ),
    );
  });

  it('does not open a session for a suspended account with a valid password', async () => {
    isSuspended = true;

    const outcome = await repository.processLoginAttempt(
      'user-1',
      jest.fn().mockResolvedValue(true),
    );

    expect(outcome).toEqual({ kind: 'suspended' });
    expect(
      query.mock.calls.some(([sql]) =>
        String(sql).includes('INSERT INTO identity.sessions'),
      ),
    ).toBe(false);
  });
});
