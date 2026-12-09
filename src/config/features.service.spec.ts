jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));

import { ConfigService } from '@nestjs/config';
import { FeaturesService } from './features.service';

describe('US-05 feature configuration', () => {
  it('Given no feature variables, When reading configuration, Then safe defaults are returned', () => {
    const service = new FeaturesService({
      get: () => undefined,
    } as unknown as ConfigService);

    const features = service.getFeatures();

    expect(features).toEqual({
      files: {
        enabled: false,
        required: false,
        acceptedMimeTypes: [],
        maxFileSizeMb: 0,
        maxFilesPerTask: 0,
      },
      quiz: {
        enabled: true,
        defaultDurationSecondsPerQuestion: 60,
        maxQuestions: 30,
      },
      notifications: { inApp: false, email: false },
    });
  });

  it('Given files are enabled and required, When reading configuration, Then both flags are exposed', () => {
    const values: Record<string, string> = {
      FILES_ENABLED: 'yes',
      FILES_REQUIRED: '1',
      QUIZ_ENABLED: 'false',
    };
    const service = new FeaturesService({
      get: (key: string) => values[key],
    } as unknown as ConfigService);

    const features = service.getFeatures();

    expect(features).toMatchObject({
      files: { enabled: true, required: true },
      quiz: { enabled: false },
    });
  });

  it('Given required files are disabled, When creating configuration, Then startup configuration is rejected', () => {
    const values: Record<string, string> = { FILES_REQUIRED: 'true' };

    const createService = () =>
      new FeaturesService({
        get: (key: string) => values[key],
      } as unknown as ConfigService);

    expect(createService).toThrow('FILES_REQUIRED cannot be true');
  });
});
