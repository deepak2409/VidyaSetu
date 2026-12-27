import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'crypto';

function getS3Config() {
  const bucket = process.env.S3_BUCKET || 'vidyasetu-assets';
  const region = process.env.S3_REGION || 'ap-south-1';
  const endpoint = process.env.S3_ENDPOINT || undefined;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID || '';
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY || '';
  return { bucket, region, endpoint, accessKeyId, secretAccessKey };
}

export function isS3Configured(): boolean {
  const cfg = getS3Config();
  return Boolean(cfg.accessKeyId && cfg.secretAccessKey && cfg.bucket);
}

function createS3Client(): S3Client {
  const cfg = getS3Config();
  return new S3Client({
    region: cfg.region,
    endpoint: cfg.endpoint,
    forcePathStyle: Boolean(cfg.endpoint),
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
}

export function buildTenantS3Key(
  schoolId: string,
  folder: string,
  fileName: string
): string {
  const cleanFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, '').replace(/^\/+|\/+$/g, '');
  const cleanFile = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const uniqueSuffix = crypto.randomBytes(6).toString('hex');
  return `schools/${schoolId}/${cleanFolder}/${Date.now()}-${uniqueSuffix}-${cleanFile}`;
}

export async function uploadBufferToS3(params: {
  schoolId: string;
  folder: string;
  fileName: string;
  contentType: string;
  body: Buffer;
}): Promise<{ key: string; uploaded: boolean; url: string | null }> {
  const key = buildTenantS3Key(params.schoolId, params.folder, params.fileName);
  if (!isS3Configured()) {
    return { key, uploaded: false, url: null };
  }

  const cfg = getS3Config();
  const client = createS3Client();
  await client.send(
    new PutObjectCommand({
      Bucket: cfg.bucket,
      Key: key,
      Body: params.body,
      ContentType: params.contentType,
    })
  );

  const url = await createPresignedDownloadUrl(key, 3600);
  return { key, uploaded: true, url };
}

export async function createPresignedUploadUrl(params: {
  schoolId: string;
  folder: string;
  fileName: string;
  contentType: string;
  expiresInSeconds?: number;
}): Promise<{ key: string; uploadUrl: string | null; configured: boolean }> {
  const key = buildTenantS3Key(params.schoolId, params.folder, params.fileName);
  if (!isS3Configured()) {
    return { key, uploadUrl: null, configured: false };
  }

  const cfg = getS3Config();
  const client = createS3Client();
  const command = new PutObjectCommand({
    Bucket: cfg.bucket,
    Key: key,
    ContentType: params.contentType,
  });

  const uploadUrl = await getSignedUrl(client, command, {
    expiresIn: params.expiresInSeconds ?? 600,
  });
  return { key, uploadUrl, configured: true };
}

export async function createPresignedDownloadUrl(
  key: string,
  expiresInSeconds = 900
): Promise<string | null> {
  if (!isS3Configured()) {
    return null;
  }

  const cfg = getS3Config();
  const client = createS3Client();
  const command = new GetObjectCommand({
    Bucket: cfg.bucket,
    Key: key,
  });

  return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
}
