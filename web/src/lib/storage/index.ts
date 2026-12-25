import "server-only";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/** Content types accepted for upload. sharp's prebuilt binaries cannot decode HEIC, so it is not listed. */
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const UPLOAD_URL_EXPIRY_SECONDS = 600;

export const originalKey = (placeId: string, photoId: string) => `originals/${placeId}/${photoId}`;
/** Processed variants are private until a moderator approves the photo... */
export const processedVariantKey = (placeId: string, photoId: string, width: number) =>
  `processed/${placeId}/${photoId}/${width}.webp`;
/** ...then they are copied here, the only prefix CloudFront serves. */
export const variantKey = (placeId: string, photoId: string, width: number) =>
  `public/${placeId}/${photoId}/${width}.webp`;

export function isAllowedImageType(type: string): type is AllowedImageType {
  return (ALLOWED_IMAGE_TYPES as readonly string[]).includes(type);
}

const globalForS3 = globalThis as unknown as { s3?: S3Client };

/** Endpoint + path-style only when set (S3Mock locally); real AWS uses the default credential chain. */
function client(): S3Client {
  if (globalForS3.s3) return globalForS3.s3;
  const endpoint = process.env.S3_ENDPOINT || undefined;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  globalForS3.s3 = new S3Client({
    region: process.env.S3_REGION || "ap-northeast-1",
    ...(endpoint ? { endpoint } : {}),
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    ...(accessKeyId && secretAccessKey ? { credentials: { accessKeyId, secretAccessKey } } : {}),
    // Presigned PUTs must not require a checksum header the browser cannot compute.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return globalForS3.s3;
}

function bucket(): string {
  const b = process.env.S3_BUCKET;
  if (!b) throw new Error("S3_BUCKET is not set");
  return b;
}

/**
 * Presigned PUT for one object. The content type and (when given) exact length are part of the
 * signature, so the browser must send them unchanged. `maxBytes` is enforced here and re-checked
 * with a HEAD on confirm.
 */
export async function createUploadUrl(opts: {
  key: string;
  contentType: string;
  maxBytes?: number;
  contentLength?: number;
}): Promise<{ url: string; headers: Record<string, string> }> {
  const maxBytes = opts.maxBytes ?? MAX_UPLOAD_BYTES;
  if (!isAllowedImageType(opts.contentType)) throw new Error(`Unsupported content type: ${opts.contentType}`);
  if (opts.contentLength !== undefined && (opts.contentLength <= 0 || opts.contentLength > maxBytes)) {
    throw new Error("File size is out of range");
  }
  const url = await getSignedUrl(
    client(),
    new PutObjectCommand({
      Bucket: bucket(),
      Key: opts.key,
      ContentType: opts.contentType,
      ...(opts.contentLength !== undefined ? { ContentLength: opts.contentLength } : {}),
    }),
    // content-type is part of the signature: S3 rejects a PUT that sends a different type than the one validated here.
    { expiresIn: UPLOAD_URL_EXPIRY_SECONDS, signableHeaders: new Set(["content-type"]) },
  );
  return { url, headers: { "Content-Type": opts.contentType } };
}

/**
 * Short-lived presigned GET for a private object (pending photos aren't served by CloudFront).
 * The response type is forced, so what is shown never depends on the stored object's metadata:
 * an image type renders inline, anything else (`null`) is sent as a download.
 */
export async function createDownloadUrl(key: string, expiresInSeconds = 300, imageType: AllowedImageType | null = "image/webp"): Promise<string> {
  return getSignedUrl(
    client(),
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
      ...(imageType
        ? { ResponseContentType: imageType, ResponseContentDisposition: "inline" }
        : { ResponseContentType: "application/octet-stream", ResponseContentDisposition: "attachment" }),
    }),
    { expiresIn: expiresInSeconds },
  );
}

export async function putObject(key: string, body: Buffer, contentType: string, cacheControl?: string) {
  await client().send(
    new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType, CacheControl: cacheControl }),
  );
}

/** Server-side copy within the bucket; replaces the metadata so the copy gets its own content type and cache headers. */
export async function copyObject(fromKey: string, toKey: string, contentType: string, cacheControl?: string) {
  await client().send(
    new CopyObjectCommand({
      Bucket: bucket(),
      Key: toKey,
      CopySource: `${bucket()}/${fromKey.split("/").map(encodeURIComponent).join("/")}`,
      MetadataDirective: "REPLACE",
      ContentType: contentType,
      CacheControl: cacheControl,
    }),
  );
}

export async function getObject(key: string): Promise<Buffer> {
  const res = await client().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
  if (!res.Body) throw new Error(`Empty object body: ${key}`);
  return Buffer.from(await res.Body.transformToByteArray());
}

export async function deleteObject(key: string) {
  await client().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}

/** Size and content type, or null when the object does not exist. */
export async function headObject(key: string): Promise<{ size: number; contentType: string | undefined } | null> {
  try {
    const res = await client().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return { size: res.ContentLength ?? 0, contentType: res.ContentType };
  } catch (err) {
    const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (e.name === "NotFound" || e.name === "NoSuchKey" || e.$metadata?.httpStatusCode === 404) return null;
    throw err;
  }
}
