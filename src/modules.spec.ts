import { DatabaseModule } from './database/database.module';
import { HealthController } from './health/health.controller';
import { HealthModule } from './health/health.module';
import { AppModule } from './app.module';
import { IdentityModule } from './modules/identity/identity.module';
import { AuthController } from './modules/identity/auth/auth.controller';
import { AuthModule } from './modules/identity/auth/auth.module';
import { AuthRepository } from './modules/identity/auth/repositories/auth.repository';
import { AuthService } from './modules/identity/auth/auth.service';
import { SessionGuard } from './modules/identity/auth/guards/session.guard';
import { OfferModule } from './modules/offer/offer.module';
import { ProfilesModule } from './modules/identity/profiles/profiles.module';

jest.mock('@nestjs/config', () => ({
  ConfigModule: {
    forRoot: () => ({ module: class ConfigModuleRoot {} }),
  },
  ConfigService: class ConfigService {},
}));

jest.mock('@nestjs/jwt', () => ({
  JwtModule: {
    registerAsync: () => ({ module: class JwtModuleRoot {} }),
  },
}));

describe('TECH-06 AppModule', () => {
  it('Given the root module, When reading its imports, Then DatabaseModule is registered', () => {
    const moduleClass = AppModule;

    const imports = Reflect.getMetadata('imports', moduleClass) as unknown[];

    expect(imports).toContain(DatabaseModule);
  });

  it('Given the root module, When reading its imports, Then IdentityModule is registered', () => {
    const moduleClass = AppModule;

    const imports = Reflect.getMetadata('imports', moduleClass) as unknown[];

    expect(imports).toContain(IdentityModule);
  });

  it('Given the root module, When reading its imports, Then HealthModule is registered', () => {
    const moduleClass = AppModule;

    const imports = Reflect.getMetadata('imports', moduleClass) as unknown[];

    expect(imports).toContain(HealthModule);
  });
});

describe('TECH-01 HealthModule', () => {
  it('Given the health module, When reading its controllers, Then HealthController is registered', () => {
    const moduleClass = HealthModule;

    const controllers = Reflect.getMetadata(
      'controllers',
      moduleClass,
    ) as unknown[];

    expect(controllers).toContain(HealthController);
  });
});

describe('TECH-08 IdentityModule', () => {
  it('Given the identity module, When reading its imports, Then AuthModule is registered', () => {
    const moduleClass = IdentityModule;

    const imports = Reflect.getMetadata('imports', moduleClass) as unknown[];

    expect(imports).toContain(AuthModule);
  });
});

describe('TECH-09 AuthModule', () => {
  it('Given the auth module, When reading its controllers, Then AuthController is registered', () => {
    const moduleClass = AuthModule;

    const controllers = Reflect.getMetadata(
      'controllers',
      moduleClass,
    ) as unknown[];

    expect(controllers).toContain(AuthController);
  });

  it('Given the auth module, When reading its providers, Then AuthService is registered', () => {
    const moduleClass = AuthModule;

    const providers = Reflect.getMetadata(
      'providers',
      moduleClass,
    ) as unknown[];

    expect(providers).toContain(AuthService);
  });

  it('Given the auth module, When reading its providers, Then AuthRepository is registered', () => {
    const moduleClass = AuthModule;

    const providers = Reflect.getMetadata(
      'providers',
      moduleClass,
    ) as unknown[];

    expect(providers).toContain(AuthRepository);
  });

  it('Given the auth module, When reading its providers, Then SessionGuard is registered', () => {
    const moduleClass = AuthModule;

    const providers = Reflect.getMetadata(
      'providers',
      moduleClass,
    ) as unknown[];

    expect(providers).toContain(SessionGuard);
  });
});

describe('TECH-10 ProfilesModule', () => {
  it('Given the profiles module, When reading its providers, Then SessionGuard is registered', () => {
    const moduleClass = ProfilesModule;

    const providers = Reflect.getMetadata(
      'providers',
      moduleClass,
    ) as unknown[];

    expect(providers).toContain(SessionGuard);
  });
});

describe('TECH-11 OfferModule', () => {
  it('Given the offer module, When reading its providers, Then SessionGuard is registered', () => {
    const moduleClass = OfferModule;

    const providers = Reflect.getMetadata(
      'providers',
      moduleClass,
    ) as unknown[];

    expect(providers).toContain(SessionGuard);
  });
});
