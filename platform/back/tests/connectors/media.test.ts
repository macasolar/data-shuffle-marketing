import { describe, expect, test } from "vitest";
import { createGcsMediaStore, objectPath, safeObjectName, type BucketLike } from "../../src/media/gcs.js";

const TENANT = "00000000-0000-4000-8000-00000000000a";

function fakeBucket() {
  const saved: { name: string; data: Buffer; opts: unknown }[] = [];
  const bucket: BucketLike = {
    name: "dsm-media",
    file: (name) => ({
      save: async (data, opts) => {
        saved.push({ name, data, opts });
      },
    }),
  };
  return { bucket, saved };
}

describe("gcs media store", () => {
  test("object names are <tenant>/<yyyy>/<mm>/<128-bit hex>/<safe name>", () => {
    const p = objectPath(TENANT, "Foto Cabecera.PNG", new Date("2026-03-31T23:30:00Z"));
    expect(p).toMatch(new RegExp(`^${TENANT}/2026/03/[0-9a-f]{32}/foto-cabecera\\.png$`));
    expect(objectPath(TENANT, "a.png", new Date("2026-12-06T00:00:00Z"))).not.toBe(objectPath(TENANT, "a.png", new Date("2026-12-06T00:00:00Z")));
    expect(() => objectPath("../other", "a.png", new Date())).toThrow();
  });

  test("names are made safe", () => {
    expect(safeObjectName("Panamá año 2026.jpg")).toBe("panama-ano-2026.jpg");
    expect(safeObjectName("../../etc/passwd")).toBe("passwd");
    expect(safeObjectName("..")).toBe("file");
    expect(safeObjectName("")).toBe("file");
    expect(safeObjectName("a\\b\\c.png")).toBe("c.png");
  });

  test("put uploads once with its content type, never overwriting, and returns the public URL", async () => {
    const { bucket, saved } = fakeBucket();
    const store = createGcsMediaStore(bucket, () => new Date("2026-12-06T15:00:00Z"));
    const { url } = await store.put(TENANT, "job-0-0.png", Buffer.from("png"), "image/png");
    expect(saved).toHaveLength(1);
    expect(saved[0]!.name).toMatch(new RegExp(`^${TENANT}/2026/12/[0-9a-f]{32}/job-0-0\\.png$`));
    expect(saved[0]!.opts).toMatchObject({ contentType: "image/png", resumable: false, preconditionOpts: { ifGenerationMatch: 0 } });
    expect(url).toBe(`https://storage.googleapis.com/dsm-media/${saved[0]!.name}`);
    await expect(store.put(TENANT, "x.png", Buffer.from(""), "image/png; evil")).rejects.toThrow(/content type/);
  });
});
