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

describe('configureApp', () => {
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

  it('refuse un rôle inconnu', async () => {
    await request(server)
      .post('/api/v1/probe')
      .send({ ...validPayload, role: 'admin' })
      .expect(400);
  });

  it('normalise le texte et accepte un payload valide', async () => {
    const response = await request(server)
      .post('/api/v1/probe')
      .send(validPayload)
      .expect(201);

    expect(response.body).toEqual({
      email: 'aicha.houngbo@example.com',
      lastName: 'Houngbo',
    });
  });
});
