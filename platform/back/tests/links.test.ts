import { describe, expect, test } from "vitest";
import { checkLinkConsistency } from "../src/checks/index.js";
import { buildLink, campaignOf, finalCopy, isWhatsappTarget, newRef, placeLink, whatsappLink } from "../src/engine/links.js";
import { samplePosts } from "./fakes.js";

const settings = { siteUrl: "https://data-shuffle.com", domains: ["blog.data-shuffle.com"], whatsapp: "+507 6123-4567" };
const base = { settings, network: "linkedin", campaign: campaignOf("social-post", 2), ref: "ABC234" };

describe("attribution links", () => {
  test("site paths and own URLs get UTM tags with the version and the ref", () => {
    const url = new URL(buildLink({ ...base, linkTarget: "/blog/x/?a=1" }));
    expect(url.origin + url.pathname).toBe("https://data-shuffle.com/blog/x/");
    expect(Object.fromEntries(url.searchParams)).toEqual({ a: "1", utm_source: "linkedin", utm_medium: "social", utm_campaign: "social-post-v2", utm_content: "ABC234" });
    expect(buildLink({ ...base, linkTarget: "https://blog.data-shuffle.com/p" })).toContain("utm_content=ABC234");
  });

  test("empty and \"whatsapp\" both build a WhatsApp link carrying the ref", () => {
    for (const t of [undefined, "", "  ", "whatsapp", "WhatsApp"]) {
      expect(isWhatsappTarget(t)).toBe(true);
      const url = buildLink({ ...base, linkTarget: t });
      expect(url.startsWith("https://wa.me/50761234567?text=")).toBe(true);
      expect(decodeURIComponent(url.split("text=")[1]!)).toContain("ABC234");
    }
    expect(decodeURIComponent(whatsappLink({ ...settings, whatsappMessage: "Hola" }, "R1").split("text=")[1]!)).toBe("Hola (ref R1)");
    expect(() => whatsappLink({}, "R")).toThrow();
  });

  test("another host or protocol is refused", () => {
    expect(() => buildLink({ ...base, linkTarget: "https://evil.example/x" })).toThrow(/dominios/);
    expect(() => buildLink({ ...base, linkTarget: "javascript:alert(1)" })).toThrow(/protocolo/);
  });

  test("refs are short and unambiguous", () => {
    expect(newRef()).toMatch(/^[2-9A-HJKMNP-Z]{6}$/);
    expect(placeLink("Lea [ENLACE] hoy", "U")).toBe("Lea U hoy");
  });
});

describe("final copy", () => {
  const post = (over: Partial<ReturnType<typeof samplePosts>["posts"][number]>) => samplePosts({ hashtags: [], ...over }).posts[0]!;
  const q = { link: "https://L", ref: "R7", settings };

  test("[ENLACE] and [REF] are replaced in text and first comment", () => {
    expect(finalCopy(post({ text: "Lea: [ENLACE] (ref [REF])", firstComment: "Ref [REF]" }), q)).toEqual({ text: "Lea: https://L (ref R7)", firstComment: "Ref R7" });
  });

  test("the link goes in the first comment only when it says [ENLACE]; else at the end of the text", () => {
    expect(finalCopy(post({ text: "Hola", firstComment: "Aquí: [ENLACE]" }), q)).toEqual({ text: "Hola", firstComment: "Aquí: https://L" });
    expect(finalCopy(post({ text: "Hola", firstComment: "Gracias" }), q)).toEqual({ text: "Hola\n\nhttps://L", firstComment: "Gracias" });
    expect(finalCopy(post({ text: "Hola" }), q).text).toBe("Hola\n\nhttps://L");
  });

  test("Instagram: no clickable URL; the WhatsApp number and the ref are in the text", () => {
    const out = finalCopy(post({ network: "instagram", text: "Escríbanos al [ENLACE] con la ref [REF]" }), q);
    expect(out.text).toBe("Escríbanos al +507 6123-4567 con la ref R7");
    const plain = finalCopy(post({ network: "instagram", text: "Hola" }), q);
    expect(plain.text).toBe("Hola\n\nWhatsApp +507 6123-4567 (ref R7)");
    expect(plain.text).not.toContain("https://");
    expect(finalCopy(post({ network: "instagram", text: "Hola" }), { ...q, settings: {} }).text).toBe("Hola\n\n(ref R7)");
  });

  test("hashtags get one # each and are not repeated", () => {
    expect(finalCopy(post({ text: "Hola #pyme [ENLACE]", hashtags: ["datos", "#pyme", "##erp"] }), q).text).toBe("Hola #pyme https://L\n\n#datos #erp");
  });
});

describe("link-consistency check", () => {
  const run = (over: Partial<ReturnType<typeof samplePosts>["posts"][number]>) => checkLinkConsistency(samplePosts(over)).problems.map((p) => p.message);

  test("agreeing posts pass", () => {
    expect(run({ cta: "articulo", linkTarget: "/blog/x/" })).toEqual([]);
    expect(run({ cta: "diagnostico", linkTarget: "" })).toEqual([]);
    expect(run({ cta: "diagnostico", linkTarget: "whatsapp", firstComment: "Escríbanos: [ENLACE]" })).toEqual([]);
  });

  test("a WhatsApp cta with a site link, an articulo cta without one, a comment promising a link, a URL in the copy", () => {
    expect(run({ cta: "diagnostico", linkTarget: "/servicios/" })[0]).toMatch(/WhatsApp/);
    expect(run({ cta: "articulo", linkTarget: undefined })[0]).toMatch(/articulo/);
    expect(run({ cta: "guardar", firstComment: "El enlace está aquí" })[0]).toMatch(/ENLACE/);
    expect(run({ cta: "guardar", text: "Vea https://x.com" })[0]).toMatch(/URL/);
  });
});
