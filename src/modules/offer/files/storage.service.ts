import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
} from '@aws-sdk/client-s3';

@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(private readonly config: ConfigService) {
    const endpoint =
      this.config.get<string>('STORAGE_ENDPOINT') || 'http://localhost:9000';
    const region = this.config.get<string>('STORAGE_REGION') || 'us-east-1';
    const accessKeyId =
      this.config.get<string>('STORAGE_ACCESS_KEY') || 'minioadmin';
    const secretAccessKey =
      this.config.get<string>('STORAGE_SECRET_KEY') || 'minioadmin';
    this.bucket = this.config.get<string>('STORAGE_BUCKET') || 'taskd';
    this.client = new S3Client({
      region,
      endpoint,
      forcePathStyle:
        (this.config.get<string>('STORAGE_FORCE_PATH_STYLE') ?? 'true') ===
        'true',
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  getBucket() {
    return this.bucket;
  }

  private bucketReady = false;

  private async ensureBucket(): Promise<void> {
    if (this.bucketReady) return;
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      this.bucketReady = true;
      return;
    } catch {
      // try create
    }
    try {
      await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
    } catch (e: unknown) {
      // ignore if already exists/owned
      const err = e as { name?: string; Code?: string } | null | undefined;
      const code = err?.name ?? err?.Code;
      if (code !== 'BucketAlreadyOwnedByYou' && code !== 'BucketAlreadyExists')
        throw e;
    }
    this.bucketReady = true;
  }

  async putObject(
    key: string,
    body: Buffer,
    contentType: string,
  ): Promise<void> {
    await this.ensureBucket();
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async getObject(
    key: string,
  ): Promise<{ body: NodeJS.ReadableStream; contentType?: string }> {
    const res = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    return {
      body: res.Body as NodeJS.ReadableStream,
      contentType: res.ContentType,
    };
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }
}
