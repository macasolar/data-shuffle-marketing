// The profile wizard and the hide rules live in the portal (front/src/checklist/profile.ts) and are ported to
// src/api/profile-rules.ts for the API. These tests fail when the two drift.
import { describe, expect, test } from "vitest";
import { loadCatalogue } from "../src/api/catalogue.js";
import { NETWORKS, profileQuestions, QUESTIONS, whyNot } from "../src/api/profile-rules.js";

// Variable path: the front is outside this package's tsconfig, so the compiler must not follow it.
const frontDir = new URL("../../front/src/checklist/", import.meta.url).pathname;
type Q = { key: string; title: unknown; help?: unknown; options: unknown[]; when?: (a: Record<string, string>) => boolean };
type Item = { id: string };
type Front = {
  QUESTIONS: Q[];
  NETWORKS: string[];
  parseAnswers: (v: Record<string, string>) => object;
  forcedOf: (v: Record<string, string>) => Set<string>;
  verdictOf: (a: object, s: { id: string }, i: Item) => { level: string };
};
const front = (await import(`${frontDir}profile.ts`)) as Front;
const { SECTIONS } = (await import(`${frontDir}data.ts`)) as { SECTIONS: { id: string; items: Item[] }[] };

describe("profile questions", () => {
  test("keys, options and labels match the portal", () => {
    expect(QUESTIONS.map((q) => q.key)).toEqual(front.QUESTIONS.map((q) => q.key));
    for (const [i, q] of QUESTIONS.entries()) {
      const f = front.QUESTIONS[i]!;
      expect(q.title).toEqual(f.title);
      expect(q.help).toEqual(f.help);
      expect(q.options).toEqual(f.options);
      // A question the portal asks conditionally says so in English.
      expect(Boolean(q.askWhen)).toBe(Boolean(f.when));
    }
    expect(NETWORKS).toEqual(front.NETWORKS);
  });

  test("the conditions say what the portal's functions do", () => {
    const sells = front.QUESTIONS.find((q) => q.key === "sells")!.when!;
    const visits = front.QUESTIONS.find((q) => q.key === "visits")!.when!;
    for (const model of ["local", "showcase", "social", "hybrid", "online"] as const) {
      expect(sells({ model })).toBe(model === "hybrid" || model === "online");
      expect(visits({ model })).toBe(model !== "online");
    }
  });

  test("get_profile_questions shape", () => {
    const en = profileQuestions("en");
    expect(en.how).toMatch(/one question at a time/);
    expect(en.questions[0]).toEqual({ key: "type", title: "What kind of business do you have?", help: null, askWhen: null, options: expect.arrayContaining([{ value: "food", label: "Restaurant or food", example: null }]) });
    expect(en.questions.find((q) => q.key === "sells")!.askWhen).toMatch(/hybrid or online/);
    expect(en.freeAnswers.map((a) => a.key)).toEqual(["site", "networks", "languages"]);
    expect(profileQuestions("es").questions[0]!.title).toBe("¿Qué tipo de negocio tienes?");
  });
});

describe("task rules", () => {
  const answers: Record<string, string>[] = [
    {},
    { type: "other", model: "online", sells: "digital" },
    { model: "local", visits: "come", networks: "facebook,instagram" },
    { model: "local", visits: "go", team: "solo", customers: "b2c", bookings: "no", markets: "one" },
    { model: "showcase", visits: "none", customers: "b2b", networks: "linkedin" },
    { model: "social", sells: "physical", networks: "tiktok,youtube,x" },
    { model: "hybrid", sells: "services", visits: "come", networks: "whatsapp", force: "waze,google-account" },
    { model: "online", sells: "physical", networks: "threads,pinterest", bookings: "yes", team: "large" },
    { model: "bogus", networks: "instagram" },
    { type: "software", model: "online", sells: "digital", customers: "b2b", goal: "trust", networks: "linkedin" },
  ];

  test("the tasks hidden for a profile are the ones the portal hides", () => {
    for (const values of answers) {
      const a = front.parseAnswers(values);
      const forced = front.forcedOf(values);
      const hiddenFront = SECTIONS.flatMap((s) => s.items.filter((i) => front.verdictOf(a, s, i).level === "hidden" && !forced.has(i.id)).map((i) => i.id)).sort();
      const hiddenBack = loadCatalogue().flatMap((s) => s.items.filter((i) => whyNot(values, s.id, i.id)).map((i) => i.id)).sort();
      expect(hiddenBack, JSON.stringify(values)).toEqual(hiddenFront);
    }
    expect(whyNot({ model: "online" }, "google-profile", "gbp-main-details")).toBe("Does not apply: you do not serve customers in person.");
    expect(whyNot({ model: "online" }, "directories", "bing-places")).toBe("Does not apply: you do not serve customers in person.");
    expect(whyNot({ networks: "facebook" }, "whatsapp", "meta-whatsapp-links")).toBe("Does not apply: you did not choose that network.");
    expect(whyNot({ networks: "whatsapp" }, "whatsapp", "meta-whatsapp-links")).toBeNull();
    expect(whyNot({ model: "online" }, "privacy", "privacy-policy")).toBeNull();
  });
});
