/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import { StorageService } from './storage.service';

const sendMock = jest.fn();
const ctorMock = jest.fn();

jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));

jest.mock('@aws-sdk/client-s3', () => {
  class S3Client {
    send = sendMock;
    constructor(opts: unknown) {
      ctorMock(opts);
    }
  }
  class PutObjectCommand {
    input: Record<string, unknown>;
    constructor(input: Record<string, unknown>) {
      this.input = input;
    }
  }
  class GetObjectCommand {
    input: Record<string, unknown>;
    constructor(input: Record<string, unknown>) {
      this.input = input;
    }
  }
  class DeleteObjectCommand {
    input: Record<string, unknown>;
    constructor(input: Record<string, unknown>) {
      this.input = input;
    }
  }
  class CreateBucketCommand {
    input: Record<string, unknown>;
    constructor(input: Record<string, unknown>) {
      this.input = input;
    }
  }
  class HeadBucketCommand {
    input: Record<string, unknown>;
    constructor(input: Record<string, unknown>) {
      this.input = input;
    }
  }
  return {
    S3Client,
    PutObjectCommand,
    GetObjectCommand,
    DeleteObjectCommand,
    CreateBucketCommand,
    HeadBucketCommand,
  };
});

function makeConfig(values: Record<string, string | undefined> = {}) {
  return {
    get: jest.fn((key: string) => values[key]),
  } as unknown as ConstructorParameters<typeof StorageService>[0];
}

describe('StorageService', () => {
  beforeEach(() => {
    sendMock.mockReset();
    ctorMock.mockClear();
  });

  it('uses defaults when config is missing', () => {
    const service = new StorageService(makeConfig({}));
    expect(service.getBucket()).toBe('taskd');
    expect(ctorMock).toHaveBeenCalledWith(
      expect.objectContaining({
        region: 'us-east-1',
        endpoint: 'http://localhost:9000',
        forcePathStyle: true,
        credentials: {
          accessKeyId: 'minioadmin',
          secretAccessKey: 'minioadmin',
        },
      }),
    );
  });

  it('uses provided config and disables forcePathStyle when not "true"', () => {
    const service = new StorageService(
      makeConfig({
        STORAGE_ENDPOINT: 'https://s3.example.com',
        STORAGE_REGION: 'eu-west-1',
        STORAGE_ACCESS_KEY: 'ak',
        STORAGE_SECRET_KEY: 'sk',
        STORAGE_BUCKET: 'mybucket',
        STORAGE_FORCE_PATH_STYLE: 'false',
      }),
    );
    expect(service.getBucket()).toBe('mybucket');
    expect(ctorMock).toHaveBeenCalledWith(
      expect.objectContaining({
        region: 'eu-west-1',
        endpoint: 'https://s3.example.com',
        forcePathStyle: false,
        credentials: { accessKeyId: 'ak', secretAccessKey: 'sk' },
      }),
    );
  });

  it('putObject ensures bucket once then sends put', async () => {
    const service = new StorageService(makeConfig({}));
    sendMock.mockResolvedValueOnce({}); // HeadBucket ok

    await service.putObject('k', Buffer.from('data'), 'text/plain');
    await service.putObject('k2', Buffer.from('data2'), 'text/plain');

    // HeadBucket called only once (second time bucketReady is true)
    const headCalls = sendMock.mock.calls.filter(
      (c: unknown[]) =>
        (c[0] as { constructor: { name: string } }).constructor.name ===
        'HeadBucketCommand',
    );
    expect(headCalls).toHaveLength(1);
    const putCalls = sendMock.mock.calls.filter(
      (c: unknown[]) =>
        (c[0] as { constructor: { name: string } }).constructor.name ===
        'PutObjectCommand',
    );
    expect(putCalls).toHaveLength(2);
    expect(
      (putCalls[0][0] as { input: Record<string, unknown> }).input,
    ).toMatchObject({
      Bucket: 'taskd',
      Key: 'k',
      ContentType: 'text/plain',
    });
  });

  it('creates bucket when head fails', async () => {
    const service = new StorageService(makeConfig({}));
    sendMock
      .mockRejectedValueOnce(new Error('not found')) // HeadBucket
      .mockResolvedValueOnce({}) // CreateBucket
      .mockResolvedValueOnce({}); // PutObject

    await service.putObject('k', Buffer.from('d'), 'image/png');

    const createCalls = sendMock.mock.calls.filter(
      (c: unknown[]) =>
        (c[0] as { constructor: { name: string } }).constructor.name ===
        'CreateBucketCommand',
    );
    expect(createCalls).toHaveLength(1);
  });

  it('ignores BucketAlreadyOwnedByYou on create', async () => {
    const service = new StorageService(makeConfig({}));
    const err = Object.assign(new Error('owned'), {
      name: 'BucketAlreadyOwnedByYou',
    });
    sendMock
      .mockRejectedValueOnce(new Error('nope')) // HeadBucket
      .mockRejectedValueOnce(err) // CreateBucket
      .mockResolvedValueOnce({}); // PutObject

    await expect(
      service.putObject('k', Buffer.from('d'), 'text/plain'),
    ).resolves.toBeUndefined();
  });

  it('ignores BucketAlreadyExists on create', async () => {
    const service = new StorageService(makeConfig({}));
    const err = { Code: 'BucketAlreadyExists' };
    sendMock
      .mockRejectedValueOnce(new Error('nope')) // HeadBucket
      .mockRejectedValueOnce(err) // CreateBucket
      .mockResolvedValueOnce({}); // PutObject

    await expect(
      service.putObject('k', Buffer.from('d'), 'text/plain'),
    ).resolves.toBeUndefined();
  });

  it('throws on unexpected create bucket error', async () => {
    const service = new StorageService(makeConfig({}));
    const err = Object.assign(new Error('boom'), { name: 'AccessDenied' });
    sendMock
      .mockRejectedValueOnce(new Error('nope')) // HeadBucket
      .mockRejectedValueOnce(err); // CreateBucket

    await expect(
      service.putObject('k', Buffer.from('d'), 'text/plain'),
    ).rejects.toThrow('boom');
  });

  it('getObject returns body and contentType', async () => {
    const service = new StorageService(makeConfig({}));
    const body = { stream: true };
    sendMock.mockResolvedValueOnce({
      Body: body,
      ContentType: 'application/pdf',
    });

    const res = await service.getObject('path/file.pdf');
    expect(res).toEqual({ body, contentType: 'application/pdf' });
    const call = sendMock.mock.calls[0][0] as {
      input: Record<string, unknown>;
    };
    expect(call.input).toMatchObject({ Bucket: 'taskd', Key: 'path/file.pdf' });
  });

  it('deleteObject sends delete command', async () => {
    const service = new StorageService(makeConfig({}));
    sendMock.mockResolvedValueOnce({});

    await service.deleteObject('path/file.pdf');
    const call = sendMock.mock.calls[0][0] as {
      constructor: { name: string };
      input: Record<string, unknown>;
    };
    expect(call.constructor.name).toBe('DeleteObjectCommand');
    expect(call.input).toMatchObject({ Bucket: 'taskd', Key: 'path/file.pdf' });
  });
});
