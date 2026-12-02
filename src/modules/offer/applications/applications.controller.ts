import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequireRoles } from '../../../common/authorization/require-roles.decorator';
import { RolesGuard } from '../../../common/authorization/roles.guard';
import { CurrentUser } from '../../identity/auth/decorators/current-session.decorator';
import { SessionGuard } from '../../identity/auth/guards/session.guard';
import type { PublicUser } from '../../identity/auth/types/registration';
import {
  AcceptApplicationDto,
  ApplyToTaskDto,
  ListCandidatesQueryDto,
  RejectApplicationDto,
  RespondSelectionDto,
} from './application.dto';
import { ApplicationsService } from './applications.service';

@ApiTags('applications')
@ApiCookieAuth('taskd_session')
@Controller()
@UseGuards(SessionGuard, RolesGuard)
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Post('tasks/:taskId/applications')
  @RequireRoles('collaborator')
  @ApiOperation({ summary: 'Candidater à une tâche' })
  apply(
    @CurrentUser() user: PublicUser,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() dto: ApplyToTaskDto,
  ) {
    return this.applications.apply(user, taskId, dto.motivationMessage);
  }

  @Get('me/applications')
  @RequireRoles('collaborator')
  @ApiOperation({ summary: 'Lister les candidatures du collaborateur' })
  listMyApplications(@CurrentUser() user: PublicUser) {
    return this.applications.listMyApplications(user);
  }

  @Delete('tasks/:taskId/applications/me')
  @RequireRoles('collaborator')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async withdraw(
    @CurrentUser() user: PublicUser,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
  ): Promise<void> {
    await this.applications.withdraw(user, taskId);
  }

  @Get('tasks/:taskId/applications')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Lister les candidatures d’une tâche' })
  listCandidates(
    @CurrentUser() user: PublicUser,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Query() query: ListCandidatesQueryDto,
  ) {
    return this.applications.listCandidates(
      user,
      taskId,
      query.includeRejected,
    );
  }

  @Get('tasks/:taskId/applications/:collaboratorId')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Consulter une candidature' })
  getCandidate(
    @CurrentUser() user: PublicUser,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Param('collaboratorId', new ParseUUIDPipe()) collaboratorId: string,
  ) {
    return this.applications.getCandidate(user, taskId, collaboratorId);
  }

  @Post('tasks/:taskId/applications/:collaboratorId/accept')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Accepter une candidature' })
  accept(
    @CurrentUser() user: PublicUser,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Param('collaboratorId', new ParseUUIDPipe()) collaboratorId: string,
    @Body() dto: AcceptApplicationDto,
  ) {
    return this.applications.accept(
      user,
      taskId,
      collaboratorId,
      dto.agreedAmount,
    );
  }

  @Post('tasks/:taskId/applications/:collaboratorId/reject')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Refuser une candidature' })
  reject(
    @CurrentUser() user: PublicUser,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Param('collaboratorId', new ParseUUIDPipe()) collaboratorId: string,
    @Body() dto: RejectApplicationDto,
  ) {
    return this.applications.reject(
      user,
      taskId,
      collaboratorId,
      dto.rejectionReason,
    );
  }

  @Post('tasks/:taskId/applications/me/respond')
  @RequireRoles('collaborator')
  @ApiOperation({ summary: 'Répondre à une sélection' })
  respond(
    @CurrentUser() user: PublicUser,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() dto: RespondSelectionDto,
  ) {
    return this.applications.respond(user, taskId, dto.response);
  }
}
