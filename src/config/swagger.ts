import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';
import { SESSION_COOKIE_NAME } from '../modules/identity/auth/auth.constants';

export const SWAGGER_PATH = 'api/docs';

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('TaskD API')
    .setDescription(
      [
        'API TaskD — contrat unique des erreurs : statusCode, code, message,',
        'fieldErrors, details, retryAfterSeconds, requestId.',
        'La session est portée par le cookie HttpOnly taskd_session.',
      ].join(' '),
    )
    .setVersion('1.0')
    .addCookieAuth(SESSION_COOKIE_NAME, { type: 'apiKey' }, SESSION_COOKIE_NAME)
    .addTag('auth', 'Inscription, connexion et session')
    .addTag('configuration', 'Configuration publique des fonctionnalités')
    .addTag('offers', 'Offres et tâches')
    .addTag('profiles', 'Profils métier et CV')
    .addTag('quizzes', 'Quiz et tentatives')
    .addTag('applications', 'Candidatures et sélections')
    .addTag('health', 'Santé du service')
    .build();

  return SwaggerModule.createDocument(app, config);
}

export function configureSwagger(app: INestApplication): OpenAPIObject {
  const document = buildOpenApiDocument(app);
  SwaggerModule.setup(SWAGGER_PATH, app, document);
  return document;
}
