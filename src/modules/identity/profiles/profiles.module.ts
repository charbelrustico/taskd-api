import { Module } from '@nestjs/common';
import { RolesGuard } from '../../../common/authorization/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { SessionGuard } from '../auth/guards/session.guard';
import { ProfilesController } from './profiles.controller';
import { ProfilesRepository } from './profiles.repository';
import { ProfilesService } from './profiles.service';

@Module({
  imports: [AuthModule],
  controllers: [ProfilesController],
  providers: [ProfilesRepository, ProfilesService, RolesGuard, SessionGuard],
  exports: [ProfilesService, ProfilesRepository],
})
export class ProfilesModule {}
