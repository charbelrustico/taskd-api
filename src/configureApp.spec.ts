import { Body, Controller, INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { RegisterDto } from './modules/identity/auth/dto/register.dto';
import { configureApp } from './configureApp';

@Controller('probe')
class ProbeController {
  @Post()
  probe(@Body() body: RegisterDto) {
    return { email: body.email, lastName: body.lastName };
  }
}

const validPayload = {
  lastName: '  Houngbo  ',
  firstName: 'Aïcha Marie',
  phoneNumber: '+2290197123456',
  email: 'Aicha.Houngbo@Example.COM',
  profession: 'Développeuse front-end',
  password: 'Motdepasse2026',
  acceptCgu: true,
  role: 'collaborator',
};

describe('US-03 configureApp validation', () => {
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ProbeController],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await app.close();
  });

  function postProbe(payload: Record<string, unknown>) {
    return request(server).post('/api/v1/probe').send(payload);
  }

  it('Given an unknown role, When posting to the probe endpoint, Then the request is rejected', async () => {
    const payload = { ...validPayload, role: 'admin' };

    const response = await postProbe(payload);

    expect(response.status).toBe(400);
  });

  it('Given a valid registration payload, When posting to the probe endpoint, Then the request is accepted', async () => {
    const payload = { ...validPayload };

    const response = await postProbe(payload);

    expect(response.status).toBe(201);
  });

  it('Given a valid registration payload, When posting to the probe endpoint, Then the email is normalized', async () => {
    const payload = { ...validPayload };

    const response = await postProbe(payload);
    const body = response.body as { email: string; lastName: string };

    expect(body.email).toBe('aicha.houngbo@example.com');
  });

  it('Given a valid registration payload, When posting to the probe endpoint, Then the last name is trimmed', async () => {
    const payload = { ...validPayload };

    const response = await postProbe(payload);
    const body = response.body as { email: string; lastName: string };

    expect(body.lastName).toBe('Houngbo');
  });
});
