import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './configureApp';
import { configureSwagger } from './config/swagger';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  configureSwagger(app);
  app.enableShutdownHooks();

  const config = app.get(ConfigService);
  const port = Number(config.get('PORT') ?? 3000);

  await app.listen(port);
  Logger.log(`identity-service écoute sur le port ${port}`, 'Bootstrap');
}

void bootstrap();
