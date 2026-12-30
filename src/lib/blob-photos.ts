import { del, put } from "@vercel/blob";
import { pendingBlobDeletions } from "@/db/schema";

export type BlobDeleteFn = (url: string) => Promise<void>;
export type BlobPutFn = (pathname: string, body: Buffer, contentType: string) => Promise<{
  url: string;
  pathname: string;
}>;

export const PLAYER_PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const PLAYER_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type PlayerPhotoType = (typeof PLAYER_PHOTO_TYPES)[number];

type InsertableDb = {
  insert: (table: typeof pendingBlobDeletions) => {
    values: (row: {
      blobUrl: string;
      pathname?: string | null;
      lastError?: string | null;
    }) => unknown;
  };
};

export function asBlobQueueDb(db: unknown): InsertableDb {
  return db as InsertableDb;
}

export async function defaultDeleteBlob(url: string) {
  await del(url);
}

export async function defaultPutBlob(pathname: string, body: Buffer, contentType: string) {
  const stored = await put(pathname, body, {
    access: "public",
    addRandomSuffix: true,
    contentType,
  });
  return { url: stored.url, pathname: stored.pathname };
}

export async function deleteBlobOrQueue(input: {
  db: InsertableDb;
  url: string | null | undefined;
  pathname?: string | null;
  deleteBlob?: BlobDeleteFn;
}) {
  const url = input.url?.trim() || "";
  const pathname = input.pathname?.trim() || null;
  if (!url && !pathname) return { deleted: false, queued: false };
  try {
    if (url) {
      await (input.deleteBlob ?? defaultDeleteBlob)(url);
    } else if (pathname) {
      await (input.deleteBlob ?? defaultDeleteBlob)(pathname);
    }
    return { deleted: true, queued: false };
  } catch (error) {
    const lastError = error instanceof Error ? error.message : String(error);
    await Promise.resolve(
      input.db.insert(pendingBlobDeletions).values({
        blobUrl: url || pathname || "",
        pathname,
        lastError,
      }),
    );
    return { deleted: false, queued: true };
  }
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0) {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((value, index) => bytes[offset + index] === value);
}

export function detectImageMime(bytes: Uint8Array): PlayerPhotoType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    bytes.length >= 12 &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return "image/webp";
  }
  return null;
}

export function looksLikeSvg(bytes: Uint8Array) {
  const prefix = Buffer.from(bytes.subarray(0, Math.min(bytes.length, 256)))
    .toString("utf8")
    .replace(/^\uFEFF/, "")
    .trimStart()
    .toLowerCase();
  return prefix.startsWith("<svg") || prefix.startsWith("<?xml");
}

export function assertPlayerPhotoBytes(bytes: Uint8Array) {
  if (bytes.byteLength === 0) {
    throw new PhotoValidationError("EMPTY");
  }
  if (bytes.byteLength > PLAYER_PHOTO_MAX_BYTES) {
    throw new PhotoValidationError("TOO_LARGE");
  }
  if (looksLikeSvg(bytes)) {
    throw new PhotoValidationError("SVG_NOT_ALLOWED");
  }
  const mime = detectImageMime(bytes);
  if (!mime) {
    throw new PhotoValidationError("UNSUPPORTED_TYPE");
  }
  return mime;
}

export class PhotoValidationError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = "PhotoValidationError";
    this.code = code;
  }
}

function readU16(bytes: Uint8Array, offset: number) {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

export function stripJpegExif(bytes: Uint8Array): Buffer {
  if (!startsWith(bytes, [0xff, 0xd8])) {
    return Buffer.from(bytes);
  }
  const out: number[] = [0xff, 0xd8];
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) {
      out.push(...bytes.subarray(i));
      break;
    }
    while (i < bytes.length && bytes[i] === 0xff && bytes[i + 1] === 0xff) {
      i += 1;
    }
    if (i + 1 >= bytes.length) break;
    const marker = bytes[i + 1];
    if (marker === 0xda) {
      out.push(...bytes.subarray(i));
      break;
    }
    if (marker === 0xd9) {
      out.push(0xff, 0xd9);
      break;
    }
    if (marker >= 0xd0 && marker <= 0xd7) {
      out.push(0xff, marker);
      i += 2;
      continue;
    }
    if (i + 3 >= bytes.length) {
      out.push(...bytes.subarray(i));
      break;
    }
    const length = readU16(bytes, i + 2);
    const skip = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (skip) {
      i += 2 + length;
      continue;
    }
    out.push(...bytes.subarray(i, i + 2 + length));
    i += 2 + length;
  }
  return Buffer.from(out);
}

function readU32le(bytes: Uint8Array, offset: number) {
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  ) >>> 0;
}

function writeU32le(value: number) {
  return [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff];
}

export function stripPngMetadata(bytes: Uint8Array): Buffer {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!startsWith(bytes, sig)) return Buffer.from(bytes);
  const drop = new Set(["eXIf", "tEXt", "iTXt", "zTXt", "tIME"]);
  const out: number[] = [...sig];
  let i = 8;
  while (i + 8 <= bytes.length) {
    const length =
      (bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3];
    const type = Buffer.from(bytes.subarray(i + 4, i + 8)).toString("ascii");
    const total = 12 + length;
    if (!drop.has(type)) {
      out.push(...bytes.subarray(i, i + total));
    }
    i += total;
    if (type === "IEND") break;
  }
  return Buffer.from(out);
}

export function stripWebpExif(bytes: Uint8Array): Buffer {
  if (
    !startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) ||
    bytes.length < 12 ||
    !startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return Buffer.from(bytes);
  }
  const chunks: Uint8Array[] = [];
  let i = 12;
  while (i + 8 <= bytes.length) {
    const type = Buffer.from(bytes.subarray(i, i + 4)).toString("ascii");
    const size = readU32le(bytes, i + 4);
    const padded = size + (size % 2);
    const total = 8 + padded;
    if (type !== "EXIF") {
      chunks.push(bytes.subarray(i, i + total));
    }
    i += total;
  }
  const payload = Buffer.concat(chunks);
  const riffSize = 4 + payload.length;
  return Buffer.concat([
    Buffer.from([0x52, 0x49, 0x46, 0x46, ...writeU32le(riffSize), 0x57, 0x45, 0x42, 0x50]),
    payload,
  ]);
}

export function stripImageMetadata(bytes: Uint8Array, mime?: PlayerPhotoType | null): Buffer {
  const type = mime ?? detectImageMime(bytes);
  if (type === "image/jpeg") return stripJpegExif(bytes);
  if (type === "image/png") return stripPngMetadata(bytes);
  if (type === "image/webp") return stripWebpExif(bytes);
  return Buffer.from(bytes);
}

export function jpegHasExif(bytes: Uint8Array) {
  let i = 2;
  while (i + 4 < bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1];
    if (marker === 0xda || marker === 0xd9) return false;
    if (marker >= 0xd0 && marker <= 0xd7) {
      i += 2;
      continue;
    }
    const length = readU16(bytes, i + 2);
    if (marker === 0xe1) {
      const payload = Buffer.from(bytes.subarray(i + 4, i + 2 + length)).toString("ascii");
      if (payload.startsWith("Exif")) return true;
    }
    i += 2 + length;
  }
  return false;
}

export async function preparePlayerPhoto(bytes: Uint8Array) {
  const mime = assertPlayerPhotoBytes(bytes);
  const stripped = stripImageMetadata(bytes, mime);
  if (mime === "image/jpeg" && jpegHasExif(stripped)) {
    throw new PhotoValidationError("EXIF_STRIP_FAILED");
  }
  return { mime, buffer: stripped };
}

export async function uploadPlayerPhoto(input: {
  playerId: string;
  bytes: Uint8Array;
  putBlob?: BlobPutFn;
}) {
  const prepared = await preparePlayerPhoto(input.bytes);
  const ext = prepared.mime === "image/png" ? "png" : prepared.mime === "image/webp" ? "webp" : "jpg";
  const putBlob = input.putBlob ?? defaultPutBlob;
  return putBlob(`player-photos/${input.playerId}/photo.${ext}`, prepared.buffer, prepared.mime);
}
