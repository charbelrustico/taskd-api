import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Pool } from 'pg';
import { PG_POOL } from './database.constants';
import { DatabaseModule } from './database.module';

jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));

type PoolProvider = {
  provide: typeof PG_POOL;
  inject: unknown[];
  useFactory: (config: ConfigService) => Pool;
};

function poolProvider(): PoolProvider {
  const providers = Reflect.getMetadata(
    'providers',
    DatabaseModule,
  ) as PoolProvider[];
  const provider = providers.find((candidate) => candidate.provide === PG_POOL);

  if (!provider) throw new Error('PG_POOL provider not found');
  return provider;
}

function configWith(databaseUrl: string): ConfigService {
  return {
    getOrThrow: jest.fn().mockReturnValue(databaseUrl),
  } as unknown as ConfigService;
}

describe('TECH-07 DatabaseModule pool factory', () => {
  let pool: Pool | undefined;
  let loggerSpy: jest.SpyInstance | undefined;

  afterEach(async () => {
    loggerSpy?.mockRestore();
    if (pool) await pool.end();
    pool = undefined;
  });

  it('Given DATABASE_URL, When creating the pool, Then the connection string is used', () => {
    const provider = poolProvider();

    pool = provider.useFactory(
      configWith('postgres://user:pass@localhost:5432/taskd'),
    );

    expect(pool.options.connectionString).toBe(
      'postgres://user:pass@localhost:5432/taskd',
    );
  });

  it('Given DATABASE_URL, When creating the pool, Then max connections is ten', () => {
    const provider = poolProvider();

    pool = provider.useFactory(
      configWith('postgres://user:pass@localhost:5432/taskd'),
    );

    expect(pool.options.max).toBe(10);
  });

  it('Given DATABASE_URL, When creating the pool, Then idle timeout is 30 seconds', () => {
    const provider = poolProvider();

    pool = provider.useFactory(
      configWith('postgres://user:pass@localhost:5432/taskd'),
    );

    expect(pool.options.idleTimeoutMillis).toBe(30_000);
  });

  it('Given DATABASE_URL, When creating the pool, Then connection timeout is 5 seconds', () => {
    const provider = poolProvider();

    pool = provider.useFactory(
      configWith('postgres://user:pass@localhost:5432/taskd'),
    );

    expect(pool.options.connectionTimeoutMillis).toBe(5_000);
  });

  it('Given a pool error, When the pool emits it, Then the error is logged', () => {
    loggerSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const provider = poolProvider();

    pool = provider.useFactory(
      configWith('postgres://user:pass@localhost:5432/taskd'),
    );
    pool.emit('error', new Error('boom'));

    expect(loggerSpy).toHaveBeenCalled();
  });
});

describe('TECH-07 DatabaseModule shutdown', () => {
  it('Given a pool, When the module is destroyed, Then the pool is ended', async () => {
    const end = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
    const moduleRef = new DatabaseModule({ end } as unknown as Pool);

    await moduleRef.onModuleDestroy();

    expect(end).toHaveBeenCalled();
  });
});
