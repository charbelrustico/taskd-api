import { Module } from '@nestjs/common';
import { RolesGuard } from '../../common/authorization/roles.guard';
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

@Module({
  imports: [IdentityModule],
  controllers: [OfferController, QuizController, ApplicationsController],
  providers: [
    OfferRepository,
    OfferService,
    QuizRepository,
    QuizService,
    RolesGuard,
    ApplicationsRepository,
    ApplicationsService,
  ],
  exports: [
    OfferService,
    OfferRepository,
    QuizService,
    QuizRepository,
    ApplicationsService,
    ApplicationsRepository,
  ],
})
export class OfferModule {}
