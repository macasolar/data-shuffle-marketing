import { describe, expect, test, vi } from "vitest";
import { armDeadline, htmlToText, isPublicAddress, parseTargetUrl, safeFetchText } from "../src/connectors/safe-fetch.js";

describe("safe fetch", () => {
  test("private, loopback, link-local and mapped addresses are not public", () => {
    for (const a of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "not-an-ip"]) {
      expect(isPublicAddress(a), a).toBe(false);
    }
    for (const a of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) expect(isPublicAddress(a), a).toBe(true);
  });

  test("only http and https, no credentials, no internal names or IP literals", () => {
    expect(parseTargetUrl("ejemplo.com.pa").toString()).toBe("https://ejemplo.com.pa/");
    for (const u of ["file:///etc/passwd", "ftp://x.com", "gopher://x.com", "http://localhost:3001", "http://api.localhost", "http://db.internal", "http://intranet", "http://127.0.0.1", "http://[::1]/", "http://169.254.169.254/latest", "https://u:p@x.com"]) {
      expect(() => parseTargetUrl(u), u).toThrow();
    }
  });

  test("a refused URL never opens a connection", async () => {
    await expect(safeFetchText("http://127.0.0.1:9/")).rejects.toThrow(/interna/);
  });

  test("pages are reduced to text without scripts or styles", () => {
    expect(htmlToText("<html><style>x{}</style><script>alert(1)</script><p>Hola&nbsp;<b>mundo</b></p><!-- c --></html>")).toBe("Hola mundo");
  });

  test("the total deadline destroys the request even while bytes keep arriving", () => {
    vi.useFakeTimers();
    const destroyed: Error[] = [];
    let fired: Error | null = null;
    const disarm = armDeadline({ destroy: (e: Error) => destroyed.push(e) }, 30_000, (e) => (fired = e));
    vi.advanceTimersByTime(29_999);
    expect(destroyed).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(destroyed[0]!.message).toMatch(/deadline/);
    expect(fired).toBe(destroyed[0]);
    const off = armDeadline({ destroy: (e: Error) => destroyed.push(e) }, 10, () => {});
    off();
    vi.advanceTimersByTime(100);
    expect(destroyed).toHaveLength(1);
    disarm();
    vi.useRealTimers();
  });
});
