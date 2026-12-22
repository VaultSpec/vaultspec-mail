import { CreateBucketCommand, DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import type { Config } from './config.ts'

/** Encrypted message bodies. Only ciphertext is ever written here. */
export class Storage {
  private s3: S3Client
  constructor(private config: Config) {
    this.s3 = new S3Client({
      region: config.S3_REGION,
      endpoint: config.S3_ENDPOINT,
      forcePathStyle: Boolean(config.S3_ENDPOINT),
      credentials: config.S3_ACCESS_KEY && config.S3_SECRET_KEY
        ? { accessKeyId: config.S3_ACCESS_KEY, secretAccessKey: config.S3_SECRET_KEY }
        : undefined,
    })
  }

  /** Local only: the S3 stand-in starts empty. On AWS the bucket is made with the rest of the infrastructure. */
  async ensureBucket() {
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket: this.config.S3_BUCKET }))
    } catch {
      await this.s3.send(new CreateBucketCommand({ Bucket: this.config.S3_BUCKET }))
    }
  }

  async ping() {
    await this.s3.send(new HeadBucketCommand({ Bucket: this.config.S3_BUCKET }))
  }

  async put(key: string, body: Uint8Array) {
    await this.s3.send(new PutObjectCommand({ Bucket: this.config.S3_BUCKET, Key: key, Body: body, ContentType: 'application/octet-stream' }))
  }

  async get(key: string): Promise<Uint8Array> {
    const out = await this.s3.send(new GetObjectCommand({ Bucket: this.config.S3_BUCKET, Key: key }))
    return out.Body!.transformToByteArray()
  }

  async delete(key: string) {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.config.S3_BUCKET, Key: key }))
  }
}
