import { Module } from '@nestjs/common';
import { RolesGuard } from '../../common/authorization/roles.guard';
import { AuthModule } from '../identity/auth/auth.module';
import { SessionGuard } from '../identity/auth/guards/session.guard';
import { IdentityModule } from '../identity/identity.module';
import { OfferController } from './offer.controller';
import { OfferRepository } from './offer.repository';
import { OfferService } from './offer.service';
import { ApplicationsController } from './applications/applications.controller';
import { ApplicationsRepository } from './applications/applications.repository';
import { ApplicationsService } from './applications/applications.service';
import { QuizController } from './quiz/quiz.controller';
import { QuizRepository } from './quiz/quiz.repository';
import { QuizService } from './quiz/quiz.service';
import { FilesController } from './files/files.controller';
import { FilesRepository } from './files/files.repository';
import { FilesService } from './files/files.service';
import { StorageService } from './files/storage.service';

@Module({
  imports: [IdentityModule, AuthModule],
  controllers: [
    OfferController,
    QuizController,
    ApplicationsController,
    FilesController,
  ],
  providers: [
    OfferRepository,
    OfferService,
    QuizRepository,
    QuizService,
    RolesGuard,
    SessionGuard,
    ApplicationsRepository,
    ApplicationsService,
    FilesRepository,
    FilesService,
    StorageService,
  ],
  exports: [
    OfferService,
    OfferRepository,
    QuizService,
    QuizRepository,
    ApplicationsService,
    ApplicationsRepository,
    FilesService,
  ],
})
export class OfferModule {}
