import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RolesGuard } from '../../../common/authorization/roles.guard';
import { RequireRoles } from '../../../common/authorization/require-roles.decorator';
import { CurrentUser } from '../auth/decorators/current-session.decorator';
import { SessionGuard } from '../auth/guards/session.guard';
import type { PublicUser } from '../auth/types/registration';
import {
  CreateJobProfileDto,
  ExperienceDto,
  ReplaceCvSkillsDto,
  UpdateExperienceDto,
  UpdateJobProfileDto,
  UpsertCvDto,
} from './profile.dto';
import { ProfilesService } from './profiles.service';

@ApiTags('profiles')
@ApiCookieAuth('taskd_session')
@Controller()
@UseGuards(SessionGuard, RolesGuard)
@RequireRoles('collaborator')
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get('me/job-profiles')
  @ApiOperation({ summary: 'Lister les profils métier du collaborateur' })
  @ApiOkResponse()
  listJobProfiles(@CurrentUser() user: PublicUser) {
    return this.profiles.listJobProfiles(user.id);
  }

  @Post('me/job-profiles')
  @ApiOperation({ summary: 'Ajouter un profil métier' })
  @ApiOkResponse()
  createJobProfile(
    @CurrentUser() user: PublicUser,
    @Body() dto: CreateJobProfileDto,
  ) {
    return this.profiles.createJobProfile(user.id, dto.title);
  }

  @Patch('me/job-profiles/:id')
  @ApiOperation({ summary: 'Modifier un profil métier' })
  @ApiOkResponse()
  updateJobProfile(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateJobProfileDto,
  ) {
    return this.profiles.updateJobProfile(user.id, id, dto.title!);
  }

  @Delete('me/job-profiles/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async deleteJobProfile(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.profiles.deleteJobProfile(user.id, id);
  }

  @Get('me/cv')
  @ApiOperation({ summary: 'Lire le CV du collaborateur' })
  @ApiOkResponse()
  getCv(@CurrentUser() user: PublicUser) {
    return this.profiles.getCv(user.id);
  }

  @Put('me/cv')
  @ApiOperation({ summary: 'Créer ou modifier le CV' })
  @ApiOkResponse()
  upsertCv(@CurrentUser() user: PublicUser, @Body() dto: UpsertCvDto) {
    return this.profiles.upsertCv(user.id, dto);
  }

  @Post('me/cv/experiences')
  @ApiOperation({ summary: 'Ajouter une expérience au CV' })
  @ApiOkResponse()
  createExperience(
    @CurrentUser() user: PublicUser,
    @Body() dto: ExperienceDto,
  ) {
    return this.profiles.createExperience(user.id, dto);
  }

  @Patch('me/cv/experiences/:id')
  @ApiOperation({ summary: 'Modifier une expérience du CV' })
  @ApiOkResponse()
  updateExperience(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateExperienceDto,
  ) {
    return this.profiles.updateExperience(user.id, id, dto);
  }

  @Delete('me/cv/experiences/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async deleteExperience(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.profiles.deleteExperience(user.id, id);
  }

  @Put('me/cv/skills')
  @ApiOperation({ summary: 'Remplacer les compétences du CV' })
  @ApiOkResponse()
  async replaceCvSkills(
    @CurrentUser() user: PublicUser,
    @Body() dto: ReplaceCvSkillsDto,
  ): Promise<{ saved: true }> {
    await this.profiles.replaceCvSkills(user.id, dto.skills);
    return { saved: true };
  }

  @Get('collaborators/:id/profile')
  @RequireRoles('delegator', 'collaborator')
  @ApiOperation({ summary: 'Consulter le profil public d’un collaborateur' })
  @ApiOkResponse()
  getPublicProfile(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) collaboratorId: string,
  ) {
    return this.profiles.getPublicProfile(user, collaboratorId);
  }
}
