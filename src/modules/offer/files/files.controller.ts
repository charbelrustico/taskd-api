import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiCookieAuth,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { Readable } from 'stream';
import { RequireRoles } from '../../../common/authorization/require-roles.decorator';
import { RolesGuard } from '../../../common/authorization/roles.guard';
import { CurrentUser } from '../../identity/auth/decorators/current-session.decorator';
import { SessionGuard } from '../../identity/auth/guards/session.guard';
import type { PublicUser } from '../../identity/auth/types/registration';
import { FilesService } from './files.service';

type UploadedFilePayload = {
  originalname: string;
  size: number;
  buffer: Buffer;
  mimetype?: string;
};

@ApiTags('files')
@ApiCookieAuth('taskd_session')
@Controller()
@UseGuards(SessionGuard, RolesGuard)
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post('tasks/:id/files')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Uploader une pièce jointe de tâche' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  async upload(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) taskId: string,
    @UploadedFile() file: UploadedFilePayload | undefined,
  ) {
    return this.files.upload(user, taskId, file);
  }

  @Get('tasks/:id/files')
  @RequireRoles('delegator', 'collaborator')
  @ApiOperation({ summary: "Lister les pièces jointes d'une tâche" })
  async list(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) taskId: string,
  ) {
    return this.files.listByTask(user, taskId);
  }

  @Get('files/:id')
  @RequireRoles('delegator', 'collaborator')
  @ApiOperation({ summary: 'Télécharger une pièce jointe' })
  async download(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) fileId: string,
    @Res() res: Response,
  ) {
    const { file, stream, contentType } = await this.files.download(
      user,
      fileId,
    );
    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${file.name.replace(/"/g, '')}"`,
    );
    (stream as Readable).pipe(res);
  }

  @Delete('files/:id')
  @RequireRoles('delegator')
  @ApiOperation({ summary: 'Supprimer une pièce jointe' })
  async remove(
    @CurrentUser() user: PublicUser,
    @Param('id', new ParseUUIDPipe()) fileId: string,
  ) {
    return this.files.delete(user, fileId);
  }
}
