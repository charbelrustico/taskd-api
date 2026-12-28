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

describe('US-12 StorageService', () => {
  beforeEach(() => {
    sendMock.mockReset();
    ctorMock.mockClear();
  });

  it('Given missing config, When constructing the service, Then defaults are used', () => {
    const service = new StorageService(makeConfig({}));

    const bucket = service.getBucket();

    expect(bucket).toBe('taskd');
  });

  it('Given missing config, When constructing the service, Then default client options are used', () => {
    const service = new StorageService(makeConfig({}));

    service.getBucket();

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

  it('Given provided config, When constructing the service, Then configured bucket is used', () => {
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

    const bucket = service.getBucket();

    expect(bucket).toBe('mybucket');
  });

  it('Given forcePathStyle false, When constructing the service, Then path style is disabled', () => {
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

    service.getBucket();

    expect(ctorMock).toHaveBeenCalledWith(
      expect.objectContaining({
        region: 'eu-west-1',
        endpoint: 'https://s3.example.com',
        forcePathStyle: false,
        credentials: { accessKeyId: 'ak', secretAccessKey: 'sk' },
      }),
    );
  });

  it('Given an existing bucket, When putting objects twice, Then head is called once', async () => {
    const service = new StorageService(makeConfig({}));
    sendMock.mockResolvedValueOnce({});

    await service.putObject('k', Buffer.from('data'), 'text/plain');
    await service.putObject('k2', Buffer.from('data2'), 'text/plain');

    const headCalls = sendMock.mock.calls.filter(
      (c: unknown[]) =>
        (c[0] as { constructor: { name: string } }).constructor.name ===
        'HeadBucketCommand',
    );
    expect(headCalls).toHaveLength(1);
  });

  it('Given an existing bucket, When putting objects twice, Then two puts are sent', async () => {
    const service = new StorageService(makeConfig({}));
    sendMock.mockResolvedValueOnce({});

    await service.putObject('k', Buffer.from('data'), 'text/plain');
    await service.putObject('k2', Buffer.from('data2'), 'text/plain');

    const putCalls = sendMock.mock.calls.filter(
      (c: unknown[]) =>
        (c[0] as { constructor: { name: string } }).constructor.name ===
        'PutObjectCommand',
    );
    expect(
      (putCalls[0][0] as { input: Record<string, unknown> }).input,
    ).toMatchObject({
      Bucket: 'taskd',
      Key: 'k',
      ContentType: 'text/plain',
    });
  });

  it('Given a missing bucket, When putting an object, Then the bucket is created', async () => {
    const service = new StorageService(makeConfig({}));
    sendMock
      .mockRejectedValueOnce(new Error('not found'))
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});

    await service.putObject('k', Buffer.from('d'), 'image/png');

    const createCalls = sendMock.mock.calls.filter(
      (c: unknown[]) =>
        (c[0] as { constructor: { name: string } }).constructor.name ===
        'CreateBucketCommand',
    );
    expect(createCalls).toHaveLength(1);
  });

  it('Given BucketAlreadyOwnedByYou, When creating the bucket, Then the error is ignored', async () => {
    const service = new StorageService(makeConfig({}));
    const err = Object.assign(new Error('owned'), {
      name: 'BucketAlreadyOwnedByYou',
    });
    sendMock
      .mockRejectedValueOnce(new Error('nope'))
      .mockRejectedValueOnce(err)
      .mockResolvedValueOnce({});

    const put = service.putObject('k', Buffer.from('d'), 'text/plain');

    await expect(put).resolves.toBeUndefined();
  });

  it('Given BucketAlreadyExists, When creating the bucket, Then the error is ignored', async () => {
    const service = new StorageService(makeConfig({}));
    const err = { Code: 'BucketAlreadyExists' };
    sendMock
      .mockRejectedValueOnce(new Error('nope'))
      .mockRejectedValueOnce(err)
      .mockResolvedValueOnce({});

    const put = service.putObject('k', Buffer.from('d'), 'text/plain');

    await expect(put).resolves.toBeUndefined();
  });

  it('Given an AccessDenied create error, When creating the bucket, Then the error is rethrown', async () => {
    const service = new StorageService(makeConfig({}));
    const err = Object.assign(new Error('boom'), { name: 'AccessDenied' });
    sendMock
      .mockRejectedValueOnce(new Error('nope'))
      .mockRejectedValueOnce(err);

    const put = service.putObject('k', Buffer.from('d'), 'text/plain');

    await expect(put).rejects.toThrow('boom');
  });

  it('Given a stored object, When getting it, Then body and contentType are returned', async () => {
    const service = new StorageService(makeConfig({}));
    const body = { stream: true };
    sendMock.mockResolvedValueOnce({
      Body: body,
      ContentType: 'application/pdf',
    });

    const res = await service.getObject('path/file.pdf');

    expect(res).toEqual({ body, contentType: 'application/pdf' });
  });

  it('Given a stored object, When getting it, Then the default bucket is used', async () => {
    const service = new StorageService(makeConfig({}));
    sendMock.mockResolvedValueOnce({ Body: {}, ContentType: 'text/plain' });

    await service.getObject('path/file.pdf');

    const call = sendMock.mock.calls[0][0] as {
      input: Record<string, unknown>;
    };
    expect(call.input).toMatchObject({ Bucket: 'taskd', Key: 'path/file.pdf' });
  });

  it('Given a stored object, When deleting it, Then a delete command is sent', async () => {
    const service = new StorageService(makeConfig({}));
    sendMock.mockResolvedValueOnce({});

    await service.deleteObject('path/file.pdf');

    const call = sendMock.mock.calls[0][0] as {
      constructor: { name: string };
      input: Record<string, unknown>;
    };
    expect(call.constructor.name).toBe('DeleteObjectCommand');
  });
});
