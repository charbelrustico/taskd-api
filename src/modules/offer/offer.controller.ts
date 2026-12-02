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
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequireRoles } from '../../common/authorization/require-roles.decorator';
import { RolesGuard } from '../../common/authorization/roles.guard';
import { CurrentUser } from '../identity/auth/decorators/current-session.decorator';
import { SessionGuard } from '../identity/auth/guards/session.guard';
import type { PublicUser } from '../identity/auth/types/registration';
import {
  CreateOfferDto,
  CreateTaskDto,
  ListOpenTasksQueryDto,
  ListOffersQueryDto,
  ReplaceTaskSkillsDto,
  UpdateOfferDto,
  UpdateTaskDto,
} from './offer.dto';
import { OfferService } from './offer.service';

@ApiTags('offers')
@ApiCookieAuth('taskd_session')
@Controller()
@UseGuards(SessionGuard, RolesGuard)
export class OfferController {
  constructor(private readonly offers: OfferService) {}

  @Post('offers')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Créer une offre' })
  createOffer(@CurrentUser() user: PublicUser, @Body() dto: CreateOfferDto) {
    return this.offers.createOffer(user, dto);
  }

  @Get('offers/me')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Lister les offres du délégueur connecté' })
  listMyOffers(
    @CurrentUser() user: PublicUser,
    @Query() query: ListOffersQueryDto,
  ) {
    return this.offers.listMyOffers(
      user,
      query.page,
      query.limit,
      query.search,
    );
  }

  @Get('skills')
  @RequireRoles('delegator', 'collaborator')
  @ApiOperation({ summary: 'Lister le référentiel de compétences' })
  listSkills() {
    return this.offers.listSkills();
  }

  @Get('offers/open')
  @RequireRoles('collaborator')
  @ApiOperation({ summary: 'Parcourir les tâches ouvertes' })
  listOpenTasks(
    @CurrentUser() user: PublicUser,
    @Query() query: ListOpenTasksQueryDto,
  ) {
    return this.offers.listOpenTasks(
      user,
      query.page,
      query.limit,
      query.search,
      query.skillIds,
    );
  }

  @Get('offers/:id')
  @RequireRoles('delegator', 'collaborator')
  @ApiOperation({ summary: 'Consulter une offre accessible' })
  getOffer(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) offerId: string,
  ) {
    return this.offers.getOffer(user, offerId);
  }

  @Patch('offers/:id')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Modifier une offre' })
  updateOffer(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) offerId: string,
    @Body() dto: UpdateOfferDto,
  ) {
    return this.offers.updateOffer(user, offerId, dto);
  }

  @Delete('offers/:id')
  @RequireRoles('delegator')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async deleteOffer(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) offerId: string,
  ): Promise<void> {
    await this.offers.deleteOffer(user, offerId);
  }

  @Post('offers/:id/publish')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Publier les tâches complètes d’une offre' })
  publishOffer(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) offerId: string,
  ) {
    return this.offers.publishOffer(user, offerId);
  }

  @Post('offers/:id/tasks')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Créer une tâche brouillon dans une offre' })
  createTask(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) offerId: string,
    @Body() dto: CreateTaskDto,
  ) {
    return this.offers.createTask(user, offerId, dto);
  }

  @Get('offers/:id/tasks')
  @RequireRoles('delegator', 'collaborator')
  @ApiOperation({ summary: 'Lister les tâches accessibles d’une offre' })
  listTasks(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) offerId: string,
  ) {
    return this.offers.listTasks(user, offerId);
  }

  @Get('tasks/:id')
  @RequireRoles('delegator', 'collaborator')
  @ApiOperation({ summary: 'Consulter une tâche accessible' })
  getTask(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) taskId: string,
  ) {
    return this.offers.getTask(user, taskId);
  }

  @Patch('tasks/:id')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Modifier une tâche brouillon' })
  updateTask(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) taskId: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.offers.updateTask(user, taskId, dto);
  }

  @Delete('tasks/:id')
  @RequireRoles('delegator')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async deleteTask(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) taskId: string,
  ): Promise<void> {
    await this.offers.deleteTask(user, taskId);
  }

  @Put('tasks/:id/skills')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Remplacer les compétences requises d’une tâche' })
  replaceTaskSkills(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) taskId: string,
    @Body() dto: ReplaceTaskSkillsDto,
  ) {
    return this.offers.replaceTaskSkills(user, taskId, dto.skillIds);
  }

  @Post('tasks/:id/publish')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Publier une tâche complète' })
  publishTask(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) taskId: string,
  ) {
    return this.offers.publishTask(user, taskId);
  }
}
