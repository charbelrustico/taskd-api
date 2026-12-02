import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireRoles } from '../../../common/authorization/require-roles.decorator';
import { RolesGuard } from '../../../common/authorization/roles.guard';
import { CurrentUser } from '../../identity/auth/decorators/current-session.decorator';
import { SessionGuard } from '../../identity/auth/guards/session.guard';
import type { PublicUser } from '../../identity/auth/types/registration';
import { SaveQuizDto, SubmitAnswerDto } from './quiz.dto';
import { QuizService } from './quiz.service';

@ApiTags('quizzes')
@ApiCookieAuth('taskd_session')
@Controller()
@UseGuards(SessionGuard, RolesGuard)
export class QuizController {
  constructor(private readonly quizzes: QuizService) {}

  @Put('tasks/:id/quiz')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Créer ou modifier le quiz d’une tâche' })
  saveQuiz(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) taskId: string,
    @Body() dto: SaveQuizDto,
  ) {
    return this.quizzes.saveQuiz(user, taskId, dto);
  }

  @Get('tasks/:id/quiz')
  @RequireRoles('delegator', 'collaborator')
  @ApiOperation({
    summary: 'Consulter le quiz sans révéler les bonnes réponses',
  })
  getQuiz(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) taskId: string,
  ) {
    return this.quizzes.getQuiz(user, taskId);
  }

  @Post('tasks/:id/quiz-attempts')
  @RequireRoles('collaborator')
  @ApiOperation({ summary: 'Commencer ou reprendre un quiz' })
  startAttempt(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) taskId: string,
  ) {
    return this.quizzes.startAttempt(user, taskId);
  }

  @Get('quiz-attempts/:id')
  @RequireRoles('collaborator')
  @ApiOperation({ summary: 'Lire une tentative de quiz' })
  getAttempt(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) attemptId: string,
  ) {
    return this.quizzes.getAttempt(user, attemptId);
  }

  @Post('quiz-attempts/:id/answers')
  @RequireRoles('collaborator')
  @ApiOperation({ summary: 'Enregistrer la réponse à la question courante' })
  answer(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) attemptId: string,
    @Body() dto: SubmitAnswerDto,
  ) {
    return this.quizzes.answer(user, attemptId, dto.questionId, dto.optionId);
  }

  @Post('quiz-attempts/:id/submit')
  @RequireRoles('collaborator')
  @ApiOperation({ summary: 'Soumettre le quiz et calculer le score' })
  submit(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) attemptId: string,
  ) {
    return this.quizzes.submit(user, attemptId);
  }

  @Post('tasks/:taskId/applications/:collaboratorId/retest')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Créer une tentative de retest' })
  createRetest(
    @CurrentUser() user: PublicUser,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Param('collaboratorId', new ParseUUIDPipe()) collaboratorId: string,
  ) {
    return this.quizzes.createRetest(user, taskId, collaboratorId);
  }
}
