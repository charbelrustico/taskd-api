import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import type { PublicUser } from '../../identity/auth/types/registration';
import { FilesRepository } from './files.repository';
import { StorageService } from './storage.service';

const ALLOWED: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const MAX_SIZE = 30 * 1024 * 1024;

@Injectable()
export class FilesService {
  constructor(
    private readonly repo: FilesRepository,
    private readonly storage: StorageService,
  ) {}

  async upload(
    user: PublicUser,
    taskId: string,
    file:
      | {
          originalname: string;
          size: number;
          buffer: Buffer;
          mimetype?: string;
        }
      | undefined,
  ) {
    if (!file) {
      throw new AppException({
        statusCode: 400,
        code: ErrorCode.VALIDATION_ERROR,
        message: 'File is required',
        fieldErrors: { file: { code: 'REQUIRED' } },
      });
    }
    const task = await this.repo.getTaskOwner(taskId);
    if (!task) throw notFound('Task not found');
    if (task.delegatorId !== user.id) throw forbidden();

    const ext = (file.originalname.split('.').pop() || '').toLowerCase();
    if (!ALLOWED[ext]) {
      throw new AppException({
        statusCode: 400,
        code: ErrorCode.VALIDATION_ERROR,
        message: 'File type not allowed',
        fieldErrors: { file: { code: 'INVALID_TYPE' } },
      });
    }
    if (!file.size || file.size <= 0 || file.size > MAX_SIZE) {
      throw new AppException({
        statusCode: 400,
        code: ErrorCode.VALIDATION_ERROR,
        message: 'File size is invalid',
        fieldErrors: {
          file: { code: 'INVALID_SIZE', params: { max: MAX_SIZE } },
        },
      });
    }

    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `tasks/${taskId}/${randomUUID()}.${ext === 'jpeg' ? 'jpg' : ext}`;
    const contentType =
      ALLOWED[ext] || file.mimetype || 'application/octet-stream';
    await this.storage.putObject(key, file.buffer, contentType);

    try {
      return await this.repo.create({
        name: safeName,
        type: ext === 'jpeg' ? 'jpg' : ext,
        size: file.size,
        path: key,
        taskId,
      });
    } catch (e) {
      await this.storage.deleteObject(key).catch(() => undefined);
      throw e;
    }
  }

  async listByTask(user: PublicUser, taskId: string) {
    const task = await this.repo.getTaskOwner(taskId);
    if (!task) throw notFound('Task not found');
    // owner can always see; others can see (task access enforced by task endpoint in UI; keep simple)
    return this.repo.listByTask(taskId);
  }

  async download(_user: PublicUser, fileId: string) {
    const file = await this.repo.getById(fileId);
    if (!file) throw notFound('File not found');
    const obj = await this.storage.getObject(file.path);
    return {
      file,
      stream: obj.body,
      contentType: obj.contentType || mimeFor(file.type),
    };
  }

  async delete(user: PublicUser, fileId: string) {
    const owner = await this.repo.getFileOwner(fileId);
    if (!owner) throw notFound('File not found');
    if (owner.delegatorId !== user.id) throw forbidden();
    const deleted = await this.repo.deleteById(fileId);
    if (!deleted) throw notFound('File not found');
    await this.storage.deleteObject(deleted.path).catch(() => undefined);
    return { deleted: true };
  }
}

function mimeFor(type: string): string {
  return ALLOWED[type] ?? 'application/octet-stream';
}

function notFound(message: string): AppException {
  return new AppException({
    statusCode: 404,
    code: ErrorCode.RESOURCE_NOT_FOUND,
    message,
  });
}
function forbidden(): AppException {
  return new AppException({
    statusCode: 403,
    code: ErrorCode.NOT_OWNER,
    message: 'Resource is owned by another user',
  });
}
