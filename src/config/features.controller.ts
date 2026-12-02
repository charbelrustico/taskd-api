import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FeaturesService } from './features.service';
import type { FeatureConfiguration } from './features.service';

@ApiTags('configuration')
@Controller('config')
export class FeaturesController {
  constructor(private readonly features: FeaturesService) {}

  @Get('features')
  @ApiOperation({ summary: 'Lire les fonctionnalités disponibles' })
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        files: { type: 'object' },
        quiz: { type: 'object' },
        notifications: { type: 'object' },
      },
    },
  })
  getFeatures(): FeatureConfiguration {
    return this.features.getFeatures();
  }
}
