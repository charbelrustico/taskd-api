import { Module } from '@nestjs/common';
import { RolesGuard } from '../../../common/authorization/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { ProfilesController } from './profiles.controller';
import { ProfilesRepository } from './profiles.repository';
import { ProfilesService } from './profiles.service';

@Module({
  imports: [AuthModule],
  controllers: [ProfilesController],
  providers: [ProfilesRepository, ProfilesService, RolesGuard],
  exports: [ProfilesService, ProfilesRepository],
})
export class ProfilesModule {}
