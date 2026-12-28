/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import { FilesService } from './files.service';
import { ErrorCode } from '../../../common/errors/error-codes';

jest.mock('./files.repository', () => ({
  FilesRepository: class FilesRepository {},
}));
jest.mock('./storage.service', () => ({
  StorageService: class StorageService {},
}));

describe('FilesService', () => {
  let service: FilesService;
  let repo: Record<string, jest.Mock>;
  let storage: Record<string, jest.Mock>;

  const user = { id: 'user-1' } as unknown as Parameters<FilesService['upload']>[0];

  beforeEach(() => {
    repo = {
      getTaskOwner: jest.fn(),
      create: jest.fn(),
      listByTask: jest.fn(),
      getById: jest.fn(),
      deleteById: jest.fn(),
      getFileOwner: jest.fn(),
    };
    storage = {
      putObject: jest.fn().mockResolvedValue(undefined),
      getObject: jest.fn(),
      deleteObject: jest.fn().mockResolvedValue(undefined),
    };
    service = new FilesService(
      repo as unknown as ConstructorParameters<typeof FilesService>[0],
      storage as unknown as ConstructorParameters<typeof FilesService>[1],
    );
  });

  describe('upload', () => {
    it('throws when file is missing', async () => {
      await expect(
        service.upload(user, 'task-1', undefined),
      ).rejects.toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
        fieldErrors: { file: { code: 'REQUIRED' } },
      });
    });

    it('throws when task not found', async () => {
      repo.getTaskOwner.mockResolvedValue(null);
      const file = {
        originalname: 'a.pdf',
        size: 10,
        buffer: Buffer.from('x'),
      };
      await expect(service.upload(user, 'task-1', file)).rejects.toMatchObject({
        code: ErrorCode.RESOURCE_NOT_FOUND,
      });
    });

    it('throws when user is not owner', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: 'other',
      });
      const file = {
        originalname: 'a.pdf',
        size: 10,
        buffer: Buffer.from('x'),
      };
      await expect(service.upload(user, 'task-1', file)).rejects.toMatchObject({
        code: ErrorCode.NOT_OWNER,
      });
    });

    it('throws when file type is not allowed', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      const file = {
        originalname: 'a.exe',
        size: 10,
        buffer: Buffer.from('x'),
      };
      await expect(service.upload(user, 'task-1', file)).rejects.toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
        fieldErrors: { file: { code: 'INVALID_TYPE' } },
      });
    });

    it('throws when file has no extension', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      const file = {
        originalname: 'noext',
        size: 10,
        buffer: Buffer.from('x'),
      };
      await expect(service.upload(user, 'task-1', file)).rejects.toMatchObject({
        fieldErrors: { file: { code: 'INVALID_TYPE' } },
      });
    });

    it('throws when size is zero', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      const file = { originalname: 'a.pdf', size: 0, buffer: Buffer.from('') };
      await expect(service.upload(user, 'task-1', file)).rejects.toMatchObject({
        fieldErrors: {
          file: { code: 'INVALID_SIZE', params: { max: 30 * 1024 * 1024 } },
        },
      });
    });

    it('throws when size exceeds max', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      const file = {
        originalname: 'a.pdf',
        size: 30 * 1024 * 1024 + 1,
        buffer: Buffer.from('x'),
      };
      await expect(service.upload(user, 'task-1', file)).rejects.toMatchObject({
        fieldErrors: { file: { code: 'INVALID_SIZE' } },
      });
    });

    it('uploads a pdf and creates record', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      repo.create.mockResolvedValue({ id: 'file-1' });
      const file = {
        originalname: 'my file.pdf',
        size: 100,
        buffer: Buffer.from('data'),
      };

      const res = await service.upload(user, 'task-1', file);

      expect(storage.putObject).toHaveBeenCalledWith(
        expect.stringMatching(/^tasks\/task-1\/.+\.pdf$/),
        file.buffer,
        'application/pdf',
      );
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'my_file.pdf',
          type: 'pdf',
          size: 100,
          taskId: 'task-1',
        }),
      );
      expect(res).toEqual({ id: 'file-1' });
    });

    it('normalizes jpeg to jpg', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      repo.create.mockResolvedValue({ id: 'file-2' });
      const file = {
        originalname: 'photo.JPEG',
        size: 50,
        buffer: Buffer.from('img'),
      };

      await service.upload(user, 'task-1', file);

      expect(storage.putObject).toHaveBeenCalledWith(
        expect.stringMatching(/\.jpg$/),
        file.buffer,
        'image/jpeg',
      );
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'jpg', name: 'photo.JPEG' }),
      );
    });

    it('cleans up storage and rethrows when repo.create fails', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      repo.create.mockRejectedValue(new Error('db down'));
      storage.deleteObject.mockResolvedValue(undefined);
      const file = {
        originalname: 'a.png',
        size: 10,
        buffer: Buffer.from('x'),
      };

      await expect(service.upload(user, 'task-1', file)).rejects.toThrow(
        'db down',
      );
      expect(storage.deleteObject).toHaveBeenCalledWith(
        expect.stringMatching(/^tasks\/task-1\//),
      );
    });

    it('still throws original error when cleanup also fails', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      repo.create.mockRejectedValue(new Error('db down'));
      storage.deleteObject.mockRejectedValue(new Error('s3 down'));
      const file = {
        originalname: 'a.png',
        size: 10,
        buffer: Buffer.from('x'),
      };

      await expect(service.upload(user, 'task-1', file)).rejects.toThrow(
        'db down',
      );
    });
  });

  describe('listByTask', () => {
    it('throws when task not found', async () => {
      repo.getTaskOwner.mockResolvedValue(null);
      await expect(service.listByTask(user, 'task-1')).rejects.toMatchObject({
        code: ErrorCode.RESOURCE_NOT_FOUND,
      });
    });

    it('returns files for task', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      repo.listByTask.mockResolvedValue([{ id: 'f1' }]);
      await expect(service.listByTask(user, 'task-1')).resolves.toEqual([
        { id: 'f1' },
      ]);
      expect(repo.listByTask).toHaveBeenCalledWith('task-1');
    });
  });

  describe('download', () => {
    it('throws when file not found', async () => {
      repo.getById.mockResolvedValue(null);
      await expect(service.download(user, 'file-1')).rejects.toMatchObject({
        code: ErrorCode.RESOURCE_NOT_FOUND,
      });
    });

    it('returns stream with contentType from storage', async () => {
      repo.getById.mockResolvedValue({ id: 'file-1', path: 'k', type: 'pdf' });
      const stream = {} as unknown;
      storage.getObject.mockResolvedValue({
        body: stream,
        contentType: 'application/pdf',
      });

      const res = await service.download(user, 'file-1');
      expect(res).toEqual({
        file: { id: 'file-1', path: 'k', type: 'pdf' },
        stream,
        contentType: 'application/pdf',
      });
    });

    it('falls back to mimeFor when storage has no contentType', async () => {
      repo.getById.mockResolvedValue({ id: 'file-1', path: 'k', type: 'png' });
      storage.getObject.mockResolvedValue({
        body: 's',
        contentType: undefined,
      });

      const res = await service.download(user, 'file-1');
      expect(res.contentType).toBe('image/png');
    });

    it('falls back to octet-stream for unknown type', async () => {
      repo.getById.mockResolvedValue({ id: 'file-1', path: 'k', type: 'bin' });
      storage.getObject.mockResolvedValue({ body: 's', contentType: '' });

      const res = await service.download(user, 'file-1');
      expect(res.contentType).toBe('application/octet-stream');
    });
  });

  describe('delete', () => {
    it('throws when file owner not found', async () => {
      repo.getFileOwner.mockResolvedValue(null);
      await expect(service.delete(user, 'file-1')).rejects.toMatchObject({
        code: ErrorCode.RESOURCE_NOT_FOUND,
      });
    });

    it('throws when user is not owner', async () => {
      repo.getFileOwner.mockResolvedValue({
        fileId: 'file-1',
        taskId: 't1',
        delegatorId: 'other',
      });
      await expect(service.delete(user, 'file-1')).rejects.toMatchObject({
        code: ErrorCode.NOT_OWNER,
      });
    });

    it('throws when file was already deleted', async () => {
      repo.getFileOwner.mockResolvedValue({
        fileId: 'file-1',
        taskId: 't1',
        delegatorId: user.id,
      });
      repo.deleteById.mockResolvedValue(null);
      await expect(service.delete(user, 'file-1')).rejects.toMatchObject({
        code: ErrorCode.RESOURCE_NOT_FOUND,
      });
    });

    it('deletes file and storage object', async () => {
      repo.getFileOwner.mockResolvedValue({
        fileId: 'file-1',
        taskId: 't1',
        delegatorId: user.id,
      });
      repo.deleteById.mockResolvedValue({
        id: 'file-1',
        path: 'tasks/t1/x.pdf',
      });

      const res = await service.delete(user, 'file-1');
      expect(res).toEqual({ deleted: true });
      expect(storage.deleteObject).toHaveBeenCalledWith('tasks/t1/x.pdf');
    });

    it('ignores storage delete failure', async () => {
      repo.getFileOwner.mockResolvedValue({
        fileId: 'file-1',
        taskId: 't1',
        delegatorId: user.id,
      });
      repo.deleteById.mockResolvedValue({
        id: 'file-1',
        path: 'tasks/t1/x.pdf',
      });
      storage.deleteObject.mockRejectedValue(new Error('s3'));

      await expect(service.delete(user, 'file-1')).resolves.toEqual({
        deleted: true,
      });
    });
  });
});
