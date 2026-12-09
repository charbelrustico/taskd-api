import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthController } from '../modules/identity/auth/auth.controller';
import { AuthService } from '../modules/identity/auth/auth.service';
import { AuthRepository } from '../modules/identity/auth/repositories/auth.repository';
import { HealthController } from '../health/health.controller';
import { buildOpenApiDocument } from './swagger';

jest.mock('@nestjs/jwt', () => ({
  JwtService: class JwtService {},
}));

jest.mock('../modules/identity/auth/auth.service', () => ({
  AuthService: class AuthService {},
}));

describe('US-03/US-05 OpenAPI documentation', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController, HealthController],
      providers: [
        {
          provide: AuthService,
          useValue: {},
        },
        {
          provide: JwtService,
          useValue: {},
        },
        {
          provide: AuthRepository,
          useValue: {},
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('Given the application, When building the document, Then the v1 auth routes are documented', () => {
    const documentBuilder = () => buildOpenApiDocument(app);

    const document = documentBuilder();
    const paths = Object.keys(document.paths);

    expect(paths).toEqual(
      expect.arrayContaining([
        '/api/v1/auth/register',
        '/api/v1/auth/login',
        '/api/v1/auth/me',
        '/api/v1/auth/logout',
        '/api/v1/health',
      ]),
    );
  });

  it('Given the login route, When reading its responses, Then lockout is documented', () => {
    const documentBuilder = () => buildOpenApiDocument(app);

    const document = documentBuilder();
    const login = document.paths['/api/v1/auth/login']?.post;

    expect(login?.responses).toHaveProperty('423');
  });

  it('Given the register route, When reading its responses, Then conflict is documented', () => {
    const documentBuilder = () => buildOpenApiDocument(app);

    const document = documentBuilder();
    const register = document.paths['/api/v1/auth/register']?.post;

    expect(register?.responses).toHaveProperty('409');
  });

  it('Given the shared error contract, When reading the document, Then the error schema is reusable', () => {
    const documentBuilder = () => buildOpenApiDocument(app);

    const document = documentBuilder();

    expect(document.components?.schemas).toHaveProperty('ApiErrorResponseDto');
  });

  it('Given the session cookie, When reading the document, Then cookie authentication is declared', () => {
    const documentBuilder = () => buildOpenApiDocument(app);

    const document = documentBuilder();

    expect(document.components?.securitySchemes).toHaveProperty(
      'taskd_session',
    );
  });

  it('Given the current scope, When reading the document, Then no file or notification route is exposed', () => {
    const documentBuilder = () => buildOpenApiDocument(app);

    const document = documentBuilder();
    const serialized = JSON.stringify(document.paths).toLowerCase();

    expect(serialized).not.toMatch(/\/(?:files|notifications)/);
  });
});
