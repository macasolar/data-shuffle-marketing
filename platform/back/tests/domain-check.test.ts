// RDAP domain check with a mocked getOnce (no network): free, registered, failures, timeouts, bad names, non-https bases.
import { beforeEach, describe, expect, test, vi } from "vitest";

const getOnce = vi.fn();
vi.mock("../src/connectors/safe-fetch.js", async (orig) => ({ ...(await orig<typeof import("../src/connectors/safe-fetch.js")>()), getOnce: (...a: unknown[]) => getOnce(...a) }));
const { assertDomainRate, checkDomain, parseDomain, resetBootstrap } = await import("../src/api/domain-check.js");

const reply = (status: number, body: unknown = "") => ({ status, contentType: "application/json", body: Buffer.from(typeof body === "string" ? body : JSON.stringify(body)), truncated: false });
const bootstrap = (services: [string[], string[]][]) => reply(200, { services });
/** Answers the IANA bootstrap first, then whatever `rdap` returns for the domain URL. */
const serve = (services: [string[], string[]][], rdap: () => unknown) =>
  getOnce.mockImplementation(async (url: URL) => (url.hostname === "data.iana.org" ? bootstrap(services) : rdap()));
const COM: [string[], string[]][] = [[["com", "net"], ["https://rdap.example-registry.com/rdap/"]]];

beforeEach(() => {
  getOnce.mockReset();
  resetBootstrap();
});

describe("checkDomain", () => {
  test("404 looks free, and the note says only buying confirms it", async () => {
    serve(COM, () => reply(404));
    const r = await checkDomain("panaderia-luz.com");
    expect(r).toMatchObject({ name: "panaderia-luz.com", status: "looks_free", label: "Looks free", registrar: null, expires: null });
    expect(r.note).toMatch(/Only buying.*renewal price.*minimum term/);
    expect(getOnce.mock.calls[1]![0].toString()).toBe("https://rdap.example-registry.com/rdap/domain/panaderia-luz.com");
  });

  test("200 is registered, with registrar and expiry when present", async () => {
    serve(COM, () => reply(200, { entities: [{ roles: ["registrar"], vcardArray: ["vcard", [["fn", {}, "text", "Namecheap"]]] }], events: [{ eventAction: "expiration", eventDate: "2027-05-01T00:00:00Z" }] }));
    expect(await checkDomain("example.com")).toMatchObject({ status: "registered", label: "Registered", registrar: "Namecheap", expires: "2027-05-01T00:00:00Z" });
    serve(COM, () => reply(200, "not json"));
    expect(await checkDomain("example.net")).toMatchObject({ status: "registered", registrar: null });
  });

  test("500, an unknown TLD, a timeout and a failed bootstrap are \"couldn't check\", never free", async () => {
    serve(COM, () => reply(500));
    expect(await checkDomain("example.com")).toMatchObject({ status: "unknown", label: "Couldn't check" });
    serve(COM, () => reply(200));
    expect(await checkDomain("example.xyz")).toMatchObject({ status: "unknown" });
    serve(COM, () => {
      throw new Error("timeout after 8000 ms");
    });
    expect(await checkDomain("example.com")).toMatchObject({ status: "unknown" });
    resetBootstrap();
    getOnce.mockRejectedValue(new Error("down"));
    expect(await checkDomain("example.com")).toMatchObject({ status: "unknown" });
  });

  test("a registry that is not https is refused: no request is made to it", async () => {
    serve([[["org"], ["http://rdap.plain.org/"]]], () => reply(404));
    expect(await checkDomain("example.org")).toMatchObject({ status: "unknown" });
    expect(getOnce).toHaveBeenCalledTimes(1); // only the bootstrap
  });

  test("a country second level is accepted and looked up by its country code", () => {
    expect(parseDomain("mybusiness.com.pa")).toEqual({ label: "mybusiness", tld: "pa" });
    expect(parseDomain("mybusiness.pa")).toEqual({ label: "mybusiness", tld: "pa" });
  });

  test("the bootstrap is cached for a day", async () => {
    serve(COM, () => reply(404));
    const now = Date.now();
    await checkDomain("a-b.com", now);
    await checkDomain("c-d.com", now + 3600_000);
    expect(getOnce.mock.calls.filter(([u]) => u.hostname === "data.iana.org")).toHaveLength(1);
    await checkDomain("e-f.com", now + 25 * 3600_000);
    expect(getOnce.mock.calls.filter(([u]) => u.hostname === "data.iana.org")).toHaveLength(2);
  });

  test.each(["Example.com", "example", "a.b.com", "www.example.com", "https://example.com", "-bad.com", "bad-.com", "exa mple.com", "example.c0m/x", `${"a".repeat(64)}.com`, "example.123", "ab--cd.com", "", "a.com.com", "a.org.net"])("bad name %j is a 400", async (name) => {
    await expect(checkDomain(name)).rejects.toMatchObject({ statusCode: 400, code: "bad_domain" });
    expect(getOnce).not.toHaveBeenCalled();
  });

  test("punycode names are allowed", async () => {
    serve([[["com"], ["https://rdap.example-registry.com/"]]], () => reply(404));
    expect(await checkDomain("xn--caf-dma.com")).toMatchObject({ status: "looks_free" });
  });

  test("30 checks a minute per person, the 31st is 429", () => {
    const t = Date.now();
    for (let i = 0; i < 30; i++) assertDomainRate("u1", t);
    expect(() => assertDomainRate("u1", t + 1000)).toThrow(expect.objectContaining({ statusCode: 429 }));
    expect(() => assertDomainRate("u2", t)).not.toThrow();
    expect(() => assertDomainRate("u1", t + 61_000)).not.toThrow();
  });
});
