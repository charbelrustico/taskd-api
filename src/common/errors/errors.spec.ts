import { Body, Controller, Get, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Equals, IsBoolean, IsString, Length } from 'class-validator';
import type { Server } from 'node:http';
import request from 'supertest';
import { configureApp } from '../../configureApp';
import { AppException } from './app.exception';
import type { AppFieldErrors } from './app.exception';
import { ErrorCode } from './error-codes';

interface ErrorBody {
  statusCode: number;
  code: string;
  message: string;
  fieldErrors: AppFieldErrors;
  details: Record<string, unknown>;
  retryAfterSeconds: number | null;
  requestId: string;
}

class ErrorProbeDto {
  @IsString()
  @Length(2, 10)
  lastName!: string;

  @IsBoolean()
  @Equals(true)
  acceptCgu!: boolean;
}

@Controller('errors-probe')
class ErrorsProbeController {
  @Post()
  probe(@Body() dto: ErrorProbeDto): ErrorProbeDto {
    return dto;
  }

  @Get('locked')
  locked(): never {
    throw new AppException({
      statusCode: 423,
      code: ErrorCode.ACCOUNT_LOCKED,
      message: 'Account temporarily locked',
      retryAfterSeconds: 600,
    });
  }

  @Get('conflict')
  conflict(): never {
    throw new AppException({
      statusCode: 409,
      code: ErrorCode.EMAIL_ALREADY_USED,
      message: 'Email already used',
      fieldErrors: {
        email: { code: 'EMAIL_ALREADY_USED' },
      },
    });
  }

  @Get('boom')
  boom(): never {
    throw new Error('SQL secret password token');
  }
}

describe('US-03/US-05 API error contract', () => {
  let server: Server;
  let app: Awaited<ReturnType<typeof createApp>>;

  beforeAll(async () => {
    app = await createApp();
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await app.close();
  });

  it('Given an invalid payload, When posting it, Then the seven contract keys are present', async () => {
    const payload = { lastName: 'A', acceptCgu: false };

    const response = await request(server)
      .post('/api/v1/errors-probe')
      .send(payload);

    expect(Object.keys(asErrorBody(response)).sort()).toEqual([
      'code',
      'details',
      'fieldErrors',
      'message',
      'requestId',
      'retryAfterSeconds',
      'statusCode',
    ]);
  });

  it('Given an invalid payload, When posting it, Then the validation code is stable', async () => {
    const payload = { lastName: 'A', acceptCgu: false };

    const response = await request(server)
      .post('/api/v1/errors-probe')
      .send(payload);

    expect(asErrorBody(response).code).toBe(ErrorCode.VALIDATION_ERROR);
  });

  it('Given a too-short last name, When posting it, Then the field error is structured', async () => {
    const payload = { lastName: 'A', acceptCgu: true };

    const response = await request(server)
      .post('/api/v1/errors-probe')
      .send(payload);

    expect(asErrorBody(response).fieldErrors.lastName).toEqual({
      code: 'MIN_LENGTH',
      params: { min: 2 },
    });
  });

  it('Given a false CGU, When posting it, Then the CGU field error is explicit', async () => {
    const payload = { lastName: 'Houngbo', acceptCgu: false };

    const response = await request(server)
      .post('/api/v1/errors-probe')
      .send(payload);

    expect(asErrorBody(response).fieldErrors.acceptCgu).toEqual({
      code: 'MUST_BE_TRUE',
    });
  });

  it('Given a missing CGU, When posting it, Then the CGU field error is required', async () => {
    const payload = { lastName: 'Houngbo' };

    const response = await request(server)
      .post('/api/v1/errors-probe')
      .send(payload);

    expect(asErrorBody(response).fieldErrors.acceptCgu).toEqual({
      code: 'REQUIRED',
    });
  });

  it('Given a locked account, When calling the endpoint, Then the lockout code is returned', async () => {
    const endpoint = '/api/v1/errors-probe/locked';

    const response = await request(server).get(endpoint);

    expect(asErrorBody(response)).toMatchObject({
      statusCode: 423,
      code: ErrorCode.ACCOUNT_LOCKED,
      retryAfterSeconds: 600,
    });
  });

  it('Given a locked account, When calling the endpoint, Then Retry-After is set', async () => {
    const endpoint = '/api/v1/errors-probe/locked';

    const response = await request(server).get(endpoint);

    expect(response.headers['retry-after']).toBe('600');
  });

  it('Given a duplicate email, When calling the endpoint, Then the email field carries the code', async () => {
    const endpoint = '/api/v1/errors-probe/conflict';

    const response = await request(server).get(endpoint);

    expect(asErrorBody(response).fieldErrors.email).toEqual({
      code: 'EMAIL_ALREADY_USED',
    });
  });

  it('Given an unexpected error, When calling the endpoint, Then the server error code is returned', async () => {
    const endpoint = '/api/v1/errors-probe/boom';

    const response = await request(server).get(endpoint);

    expect(asErrorBody(response)).toMatchObject({
      statusCode: 500,
      code: ErrorCode.INTERNAL_ERROR,
      details: {},
    });
  });

  it('Given an unexpected error, When calling the endpoint, Then no technical detail leaks', async () => {
    const endpoint = '/api/v1/errors-probe/boom';

    const response = await request(server).get(endpoint);

    expect(JSON.stringify(asErrorBody(response))).not.toContain('SQL secret');
  });

  it('Given a client request id, When an error occurs, Then the body and header share it', async () => {
    const requestId = 'client-request-123';
    const endpoint = '/api/v1/errors-probe/locked';

    const response = await request(server)
      .get(endpoint)
      .set('X-Request-Id', requestId);

    expect({
      body: asErrorBody(response).requestId,
      header: response.headers['x-request-id'],
    }).toEqual({ body: requestId, header: requestId });
  });
});

function asErrorBody(response: { body: unknown }): ErrorBody {
  return response.body as ErrorBody;
}

async function createApp() {
  const moduleRef = await Test.createTestingModule({
    controllers: [ErrorsProbeController],
  }).compile();

  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();

  return app;
}
