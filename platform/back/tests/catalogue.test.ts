import { afterEach, describe, expect, test } from "vitest";
import { aliasHeaders, allFields, loadCatalogue, resolve } from "../src/api/catalogue.js";

describe("catalogue resolver", () => {
  const nap = () => loadCatalogue().flatMap((s) => s.items).find((t) => t.id === "business-nap")!;
  afterEach(() => {
    nap().aliases = [];
    nap().name = "business.nap";
  });

  test("resolves a section, task or field by id or current name", () => {
    expect(resolve("section", "business").via).toBe("id");
    expect(resolve("task", "business-nap").node.name).toBe("business.nap");
    expect(resolve("task", "BUSINESS.NAP").via).toBe("name");
    const f = resolve("field", "business-nap/exact-public-name");
    expect(f.node.name).toBe("business.nap.exact_public_name");
    expect(resolve("field", "business.nap.exact_public_name").node.id).toBe(f.node.id);
  });

  test("a renamed task still resolves by its old name and says what to use now", () => {
    nap().aliases = ["business.nap"];
    nap().name = "business.canonical_nap";
    const r = resolve("task", "business.nap");
    expect(r.node.id).toBe("business-nap");
    expect(aliasHeaders(r)).toEqual({ deprecation: "true", "x-current-name": "business.canonical_nap" });
    expect(aliasHeaders(resolve("task", "business-nap"))).toEqual({});
  });

  test("an unknown reference is a 404", () => {
    expect(() => resolve("task", "nap-canonico")).toThrowError(/no encontrad/i);
  });

  test("field ids are global as task/field", () => {
    const ids = allFields().map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
