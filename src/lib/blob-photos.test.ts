import { describe, expect, it } from "vitest";
import { pendingBlobDeletions } from "@/db/schema";
import {
  assertPlayerPhotoBytes,
  deleteBlobOrQueue,
  jpegHasExif,
  PhotoValidationError,
  stripJpegExif,
  stripImageMetadata,
} from "./blob-photos";

function jpegWithFakeExif() {
  const exif = Buffer.from("Exif\0\0FAKE-EXIF-SEGMENT", "ascii");
  const app1Len = exif.length + 2;
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    Buffer.from([0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff]),
    exif,
    Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x00, 0x01, 0x00, 0xff, 0xd9]),
  ]);
}

describe("player photo validation", () => {
  it("strips a fake JPEG APP1 EXIF segment", () => {
    const original = jpegWithFakeExif();
    expect(jpegHasExif(original)).toBe(true);
    const stripped = stripJpegExif(original);
    expect(jpegHasExif(stripped)).toBe(false);
    expect(Buffer.from(stripped).includes(Buffer.from("Exif"))).toBe(false);
    expect(stripped[0]).toBe(0xff);
    expect(stripped[1]).toBe(0xd8);
  });

  it("rejects SVG even when the filename would look like jpeg", () => {
    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    expect(() => assertPlayerPhotoBytes(svg)).toThrow(PhotoValidationError);
    try {
      assertPlayerPhotoBytes(svg);
    } catch (error) {
      expect((error as PhotoValidationError).code).toBe("SVG_NOT_ALLOWED");
    }
  });

  it("rejects xml-prefixed SVG", () => {
    const svg = Buffer.from("<?xml version='1.0'?><svg></svg>");
    expect(() => assertPlayerPhotoBytes(svg)).toThrow(PhotoValidationError);
  });

  it("accepts JPEG magic bytes and keeps a strip that still starts with SOI", () => {
    const jpeg = jpegWithFakeExif();
    expect(assertPlayerPhotoBytes(jpeg)).toBe("image/jpeg");
    expect(stripImageMetadata(jpeg, "image/jpeg")[0]).toBe(0xff);
  });

  it("queues Blob deletions when del() fails", async () => {
    const queued: unknown[] = [];
    const db = {
      insert: (table: typeof pendingBlobDeletions) => {
        expect(table).toBe(pendingBlobDeletions);
        return {
          values: (row: { blobUrl: string; pathname?: string | null; lastError?: string | null }) => {
            queued.push(row);
            return row;
          },
        };
      },
    };
    const result = await deleteBlobOrQueue({
      db,
      url: "https://blob.example.test/photo.jpg",
      pathname: "player-photos/x.jpg",
      deleteBlob: async () => {
        throw new Error("blob down");
      },
    });
    expect(result).toEqual({ deleted: false, queued: true });
    expect(queued).toEqual([
      {
        blobUrl: "https://blob.example.test/photo.jpg",
        pathname: "player-photos/x.jpg",
        lastError: "blob down",
      },
    ]);
  });
});
