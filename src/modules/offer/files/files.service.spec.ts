import { FilesService } from './files.service';
import { ErrorCode } from '../../../common/errors/error-codes';

jest.mock('./files.repository', () => ({
  FilesRepository: class FilesRepository {},
}));
jest.mock('./storage.service', () => ({
  StorageService: class StorageService {},
}));

describe('US-12 FilesService', () => {
  let service: FilesService;
  let repo: Record<string, jest.Mock>;
  let storage: Record<string, jest.Mock>;

  const user = { id: 'user-1' } as unknown as Parameters<
    FilesService['upload']
  >[0];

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
    it('Given a missing file, When uploading, Then REQUIRED is rejected', async () => {
      const file = undefined;

      const upload = service.upload(user, 'task-1', file);

      await expect(upload).rejects.toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
        fieldErrors: { file: { code: 'REQUIRED' } },
      });
    });

    it('Given a missing task, When uploading, Then RESOURCE_NOT_FOUND is rejected', async () => {
      repo.getTaskOwner.mockResolvedValue(null);
      const file = {
        originalname: 'a.pdf',
        size: 10,
        buffer: Buffer.from('x'),
      };

      const upload = service.upload(user, 'task-1', file);

      await expect(upload).rejects.toMatchObject({
        code: ErrorCode.RESOURCE_NOT_FOUND,
      });
    });

    it('Given another user owns the task, When uploading, Then NOT_OWNER is rejected', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: 'other',
      });
      const file = {
        originalname: 'a.pdf',
        size: 10,
        buffer: Buffer.from('x'),
      };

      const upload = service.upload(user, 'task-1', file);

      await expect(upload).rejects.toMatchObject({
        code: ErrorCode.NOT_OWNER,
      });
    });

    it('Given a disallowed extension, When uploading, Then INVALID_TYPE is rejected', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      const file = {
        originalname: 'a.exe',
        size: 10,
        buffer: Buffer.from('x'),
      };

      const upload = service.upload(user, 'task-1', file);

      await expect(upload).rejects.toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
        fieldErrors: { file: { code: 'INVALID_TYPE' } },
      });
    });

    it('Given a file without extension, When uploading, Then INVALID_TYPE is rejected', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      const file = {
        originalname: 'noext',
        size: 10,
        buffer: Buffer.from('x'),
      };

      const upload = service.upload(user, 'task-1', file);

      await expect(upload).rejects.toMatchObject({
        fieldErrors: { file: { code: 'INVALID_TYPE' } },
      });
    });

    it('Given a zero-size file, When uploading, Then INVALID_SIZE is rejected', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      const file = { originalname: 'a.pdf', size: 0, buffer: Buffer.from('') };

      const upload = service.upload(user, 'task-1', file);

      await expect(upload).rejects.toMatchObject({
        fieldErrors: {
          file: { code: 'INVALID_SIZE', params: { max: 30 * 1024 * 1024 } },
        },
      });
    });

    it('Given an oversized file, When uploading, Then INVALID_SIZE is rejected', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      const file = {
        originalname: 'a.pdf',
        size: 30 * 1024 * 1024 + 1,
        buffer: Buffer.from('x'),
      };

      const upload = service.upload(user, 'task-1', file);

      await expect(upload).rejects.toMatchObject({
        fieldErrors: { file: { code: 'INVALID_SIZE' } },
      });
    });

    it('Given a valid pdf, When uploading, Then storage receives the file', async () => {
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

      await service.upload(user, 'task-1', file);

      expect(storage.putObject).toHaveBeenCalledWith(
        expect.stringMatching(/^tasks\/task-1\/.+\.pdf$/),
        file.buffer,
        'application/pdf',
      );
    });

    it('Given a valid pdf, When uploading, Then a normalized record is created', async () => {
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

      expect(res).toEqual({ id: 'file-1' });
    });

    it('Given a JPEG file, When uploading, Then it is normalized to jpg', async () => {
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

      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'jpg', name: 'photo.JPEG' }),
      );
    });

    it('Given a failing repo create, When uploading, Then storage object is cleaned up', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      repo.create.mockRejectedValue(new Error('db down'));
      const file = {
        originalname: 'a.png',
        size: 10,
        buffer: Buffer.from('x'),
      };

      await service.upload(user, 'task-1', file).catch(() => undefined);

      expect(storage.deleteObject).toHaveBeenCalledWith(
        expect.stringMatching(/^tasks\/task-1\//),
      );
    });

    it('Given a failing repo create and cleanup, When uploading, Then the original error is rethrown', async () => {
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

      const upload = service.upload(user, 'task-1', file);

      await expect(upload).rejects.toThrow('db down');
    });
  });

  describe('listByTask', () => {
    it('Given a missing task, When listing files, Then RESOURCE_NOT_FOUND is rejected', async () => {
      repo.getTaskOwner.mockResolvedValue(null);

      const listing = service.listByTask(user, 'task-1');

      await expect(listing).rejects.toMatchObject({
        code: ErrorCode.RESOURCE_NOT_FOUND,
      });
    });

    it('Given an owned task, When listing files, Then the repository files are returned', async () => {
      repo.getTaskOwner.mockResolvedValue({
        taskId: 'task-1',
        delegatorId: user.id,
      });
      repo.listByTask.mockResolvedValue([{ id: 'f1' }]);

      const res = await service.listByTask(user, 'task-1');

      expect(res).toEqual([{ id: 'f1' }]);
    });
  });

  describe('download', () => {
    it('Given a missing file, When downloading, Then RESOURCE_NOT_FOUND is rejected', async () => {
      repo.getById.mockResolvedValue(null);

      const download = service.download(user, 'file-1');

      await expect(download).rejects.toMatchObject({
        code: ErrorCode.RESOURCE_NOT_FOUND,
      });
    });

    it('Given a stored file, When downloading, Then the stream and contentType are returned', async () => {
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

    it('Given storage without contentType, When downloading, Then mimeFor is used', async () => {
      repo.getById.mockResolvedValue({ id: 'file-1', path: 'k', type: 'png' });
      storage.getObject.mockResolvedValue({
        body: 's',
        contentType: undefined,
      });

      const res = await service.download(user, 'file-1');

      expect(res.contentType).toBe('image/png');
    });

    it('Given an unknown file type, When downloading, Then octet-stream is used', async () => {
      repo.getById.mockResolvedValue({ id: 'file-1', path: 'k', type: 'bin' });
      storage.getObject.mockResolvedValue({ body: 's', contentType: '' });

      const res = await service.download(user, 'file-1');

      expect(res.contentType).toBe('application/octet-stream');
    });
  });

  describe('delete', () => {
    it('Given a missing file owner, When deleting, Then RESOURCE_NOT_FOUND is rejected', async () => {
      repo.getFileOwner.mockResolvedValue(null);

      const deletion = service.delete(user, 'file-1');

      await expect(deletion).rejects.toMatchObject({
        code: ErrorCode.RESOURCE_NOT_FOUND,
      });
    });

    it('Given another user owns the file, When deleting, Then NOT_OWNER is rejected', async () => {
      repo.getFileOwner.mockResolvedValue({
        fileId: 'file-1',
        taskId: 't1',
        delegatorId: 'other',
      });

      const deletion = service.delete(user, 'file-1');

      await expect(deletion).rejects.toMatchObject({
        code: ErrorCode.NOT_OWNER,
      });
    });

    it('Given an already deleted file, When deleting, Then RESOURCE_NOT_FOUND is rejected', async () => {
      repo.getFileOwner.mockResolvedValue({
        fileId: 'file-1',
        taskId: 't1',
        delegatorId: user.id,
      });
      repo.deleteById.mockResolvedValue(null);

      const deletion = service.delete(user, 'file-1');

      await expect(deletion).rejects.toMatchObject({
        code: ErrorCode.RESOURCE_NOT_FOUND,
      });
    });

    it('Given an owned file, When deleting, Then the storage object is deleted', async () => {
      repo.getFileOwner.mockResolvedValue({
        fileId: 'file-1',
        taskId: 't1',
        delegatorId: user.id,
      });
      repo.deleteById.mockResolvedValue({
        id: 'file-1',
        path: 'tasks/t1/x.pdf',
      });

      await service.delete(user, 'file-1');

      expect(storage.deleteObject).toHaveBeenCalledWith('tasks/t1/x.pdf');
    });

    it('Given a failing storage delete, When deleting, Then the file deletion still succeeds', async () => {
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

      const deletion = service.delete(user, 'file-1');

      await expect(deletion).resolves.toEqual({ deleted: true });
    });
  });
});
