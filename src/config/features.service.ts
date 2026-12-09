import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface FeatureConfiguration {
  files: {
    enabled: boolean;
    required: boolean;
    acceptedMimeTypes: string[];
    maxFileSizeMb: number;
    maxFilesPerTask: number;
  };
  quiz: {
    enabled: boolean;
    defaultDurationSecondsPerQuestion: number;
    maxQuestions: number;
  };
  notifications: {
    inApp: false;
    email: false;
  };
}

@Injectable()
export class FeaturesService {
  private readonly configuration: FeatureConfiguration;

  constructor(config: ConfigService) {
    const filesEnabled = readBoolean(config, 'FILES_ENABLED', false);
    const filesRequired = readBoolean(config, 'FILES_REQUIRED', false);

    if (filesRequired && !filesEnabled) {
      throw new Error(
        'FILES_REQUIRED cannot be true when FILES_ENABLED is false',
      );
    }

    this.configuration = {
      files: {
        enabled: filesEnabled,
        required: filesRequired,
        acceptedMimeTypes: [],
        maxFileSizeMb: 0,
        maxFilesPerTask: 0,
      },
      quiz: {
        enabled: readBoolean(config, 'QUIZ_ENABLED', true),
        defaultDurationSecondsPerQuestion: 60,
        maxQuestions: 30,
      },
      notifications: { inApp: false, email: false },
    };
  }

  getFeatures(): FeatureConfiguration {
    return this.configuration;
  }
}

function readBoolean(
  config: ConfigService,
  key: string,
  defaultValue: boolean,
): boolean {
  const value = config.get<string | boolean | undefined>(key);

  if (value === undefined) {
    return defaultValue;
  }

  if (typeof value === 'boolean') {
    return value;
  }

  return ['true', '1', 'yes'].includes(value.trim().toLowerCase());
}
