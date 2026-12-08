// Media on Google Cloud Storage. Metricool only takes public URLs, so every object is public and
// its path carries 128 random bits: unguessable, and never listed. This store only writes: no list, no delete.
import { randomBytes } from "node:crypto";
import { Storage } from "@google-cloud/storage";
import type { MediaStore } from "../connectors/types.js";

/** The slice of a GCS bucket this store uses, so tests can pass a fake. */
export type BucketLike = {
  name: string;
  file(name: string): {
    save(data: Buffer, opts: { contentType: string; resumable: boolean; metadata: { cacheControl: string }; preconditionOpts: { ifGenerationMatch: number } }): Promise<unknown>;
  };
};

/** Keeps letters, digits, dot, dash and underscore; everything else becomes a dash. */
export function safeObjectName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const clean = base
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[.-]+|-+$/g, "")
    .slice(-100);
  return clean || "file";
}

/** <tenant>/<yyyy>/<mm>/<random 128-bit hex>/<safe name>, month in UTC. */
export function objectPath(tenantId: string, name: string, now: Date, random = randomBytes(16).toString("hex")): string {
  if (!/^[A-Za-z0-9-]+$/.test(tenantId)) throw new Error(`invalid tenant id for a media path: "${tenantId}"`);
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${tenantId}/${yyyy}/${mm}/${random}/${safeObjectName(name)}`;
}

export function createGcsMediaStore(bucket: BucketLike, now: () => Date = () => new Date()): MediaStore {
  return {
    async put(tenantId, name, bytes, contentType) {
      if (!/^[a-z]+\/[a-z0-9.+-]+$/i.test(contentType)) throw new Error(`invalid content type: "${contentType}"`);
      const path = objectPath(tenantId, name, now());
      // ifGenerationMatch 0: the upload fails rather than overwrite an existing object.
      await bucket.file(path).save(bytes, {
        contentType,
        resumable: false,
        metadata: { cacheControl: "public, max-age=31536000, immutable" },
        preconditionOpts: { ifGenerationMatch: 0 },
      });
      const encoded = path.split("/").map(encodeURIComponent).join("/");
      return { url: `https://storage.googleapis.com/${bucket.name}/${encoded}` };
    },
  };
}

/** Production store: credentials from GOOGLE_APPLICATION_CREDENTIALS, read by the client library itself. */
export function gcsMediaStore(bucketName: string): MediaStore {
  return createGcsMediaStore(new Storage().bucket(bucketName) as unknown as BucketLike);
}
