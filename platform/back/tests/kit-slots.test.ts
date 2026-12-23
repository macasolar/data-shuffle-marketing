// The back copy of the brand kit slots (src/api/kit-slots.ts) must match the portal's (front/src/checklist/kit.ts).
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { KIT_SLOTS } from "../src/api/kit-slots.js";

describe("kit slots", () => {
  test("same ids, kinds, multiple and accept as the front kit", async () => {
    const frontFile = fileURLToPath(new URL("../../front/src/checklist/kit.ts", import.meta.url));
    const { KIT_SECTIONS } = (await import(/* @vite-ignore */ frontFile)) as { KIT_SECTIONS: { slots: { id: string; kind: string; multiple?: boolean; accept?: string; public?: boolean; label: { es: string } }[] }[] };
    const front = KIT_SECTIONS.flatMap((s) => s.slots);
    expect(Object.keys(KIT_SLOTS).sort()).toEqual(front.map((s) => s.id).sort());
    for (const s of front) {
      const b = KIT_SLOTS[s.id]!;
      expect(b.kind, s.id).toBe(s.kind);
      expect(b.es, s.id).toBe(s.label.es);
      if (s.kind === "file") {
        expect(b.accept, s.id).toBe(s.accept);
        expect(Boolean(b.multiple), s.id).toBe(Boolean(s.multiple));
        expect(Boolean(b.public), s.id).toBe(Boolean(s.public));
      }
    }
  });
});
