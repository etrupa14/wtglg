/**
 * Browser-side preparation of a picked photo: decode (including iPhone HEIC where the browser can),
 * downscale to a sensible long edge and re-encode as JPEG, so uploads are small. The server still
 * validates and strips metadata; this is for people's data plans.
 */
export const MAX_LONG_EDGE = 2560;
export const JPEG_QUALITY = 0.85;
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
/** Refuse absurd inputs before trying to decode them (memory). */
export const MAX_SOURCE_BYTES = 80 * 1024 * 1024;

export type PrepareErrorCode = "unsupported_type" | "heic_undecodable" | "unreadable" | "too_large";

export class PrepareError extends Error {
  constructor(readonly code: PrepareErrorCode) {
    super(code);
    this.name = "PrepareError";
  }
}

export const PREPARE_MESSAGES: Record<PrepareErrorCode, string> = {
  unsupported_type: "Please choose a JPEG, PNG or WebP photo.",
  heic_undecodable:
    "This browser can't open iPhone (HEIC) photos. On your iPhone, choose a JPEG instead: Settings > Camera > Formats > Most Compatible, or share the photo as JPEG.",
  unreadable: "We couldn't read that file as a photo. Try a different one.",
  too_large: "That photo is still over 15 MB after shrinking it. Try a smaller one.",
};

export type FileKind = "supported" | "heic" | "unsupported";

const SUPPORTED = new Set(["image/jpeg", "image/png", "image/webp"]);
const HEIC = new Set(["image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"]);

/** Classify by MIME type, falling back to the extension (some browsers give HEIC an empty type). */
export function classifyFile(file: { name: string; type: string }): FileKind {
  const type = file.type.toLowerCase();
  if (SUPPORTED.has(type)) return "supported";
  if (HEIC.has(type)) return "heic";
  if (type === "" || type === "application/octet-stream") {
    const ext = file.name.toLowerCase().split(".").pop() ?? "";
    if (ext === "heic" || ext === "heif") return "heic";
    if (["jpg", "jpeg", "png", "webp"].includes(ext)) return "supported";
  }
  return "unsupported";
}

/** Scale (w, h) down so the longer side is at most `max`; never up. */
export function fitWithin(width: number, height: number, max = MAX_LONG_EDGE): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= max) return { width, height };
  const scale = max / long;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export type PreparedImage = { blob: Blob; contentType: "image/jpeg" | "image/png" | "image/webp"; width: number; height: number };

type Decoded = { source: CanvasImageSource; width: number; height: number; release: () => void };

async function decode(file: File): Promise<Decoded> {
  if (typeof createImageBitmap === "function") {
    try {
      // "from-image" applies the EXIF orientation, so portrait phone photos aren't sideways.
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch {
      // fall through to <img>
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new PrepareError("unreadable");
  }
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  const kind = classifyFile(file);
  if (kind === "unsupported") throw new PrepareError("unsupported_type");
  if (file.size > MAX_SOURCE_BYTES) throw new PrepareError("too_large");

  let decoded: Decoded;
  try {
    decoded = await decode(file);
  } catch (err) {
    throw kind === "heic" ? new PrepareError("heic_undecodable") : err instanceof PrepareError ? err : new PrepareError("unreadable");
  }
  try {
    const size = fitWithin(decoded.width, decoded.height);
    const resized = size.width !== decoded.width || size.height !== decoded.height;
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new PrepareError("unreadable");
    ctx.fillStyle = "#ffffff"; // transparent PNGs would turn black as JPEG
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(decoded.source, 0, 0, size.width, size.height);
    const jpeg = await toBlob(canvas);
    canvas.width = canvas.height = 0; // release the pixel buffer

    // Keep the untouched file only when it is already smaller and needs no shrinking.
    if (kind === "supported" && !resized && (!jpeg || file.size <= jpeg.size) && file.size <= MAX_UPLOAD_BYTES) {
      return { blob: file, contentType: file.type as PreparedImage["contentType"], ...size };
    }
    if (!jpeg) throw new PrepareError("unreadable");
    if (jpeg.size > MAX_UPLOAD_BYTES) throw new PrepareError("too_large");
    return { blob: jpeg, contentType: "image/jpeg", ...size };
  } finally {
    decoded.release();
  }
}

/** PUT `blob` to a presigned URL with progress (fetch can't report upload progress). */
export function putWithProgress(opts: {
  url: string;
  headers: Record<string, string>;
  blob: Blob;
  onProgress: (fraction: number) => void;
  onStart?: (abort: () => void) => void;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", opts.url);
    for (const [k, v] of Object.entries(opts.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) opts.onProgress(e.loaded / e.total);
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("network error"));
    xhr.onabort = () => reject(new Error("aborted"));
    opts.onStart?.(() => xhr.abort());
    xhr.send(opts.blob);
  });
}
