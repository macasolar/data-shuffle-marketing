import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { anchorOf, createFactsSource, parseFacts } from "../../src/connectors/facts/index.js";

const FACTS = fileURLToPath(new URL("../../../../marketing/facts/", import.meta.url));

describe("facts parser", () => {
  it("parses blocks, inherited dates, pending quotes and kinds", () => {
    const md = [
      "# Archivo",
      "Intro que no es un hecho.",
      "Última confirmación: 2026-10-30.",
      "## Precio base",
      "- El diagnóstico cuesta 0.",
      "## Datos",
      "- Hecho firme",
      "> ⚠️ POR CONFIRMAR: algo dudoso",
      "> que sigue aquí",
      "### Sub tema",
      "Texto",
      "- Última confirmación: pendiente",
      "## Datos",
      "otro",
    ].join("\n");
    expect(parseFacts("x.md", md)).toEqual([
      { content: "- El diagnóstico cuesta 0.", source: "facts/x.md#precio-base", kind: "price", topic: "Precio base", confirmedAt: "2026-10-30", pendingConfirmation: false },
      { content: "- Hecho firme", source: "facts/x.md#datos", kind: "general", topic: "Datos", confirmedAt: "2026-10-30", pendingConfirmation: false },
      { content: "⚠️ POR CONFIRMAR: algo dudoso\nque sigue aquí", source: "facts/x.md#datos", kind: "general", topic: "Datos", confirmedAt: null, pendingConfirmation: true },
      { content: "Texto", source: "facts/x.md#sub-tema", kind: "general", topic: "Datos > Sub tema", confirmedAt: null, pendingConfirmation: true },
      { content: "otro", source: "facts/x.md#datos-1", kind: "general", topic: "Datos", confirmedAt: "2026-10-30", pendingConfirmation: false },
    ]);
    expect(anchorOf("¿Hacen facturación electrónica con la DGI?")).toBe("hacen-facturación-electrónica-con-la-dgi");
  });

  it("reads the real facts/ folder", async () => {
    const facts = await createFactsSource(FACTS).load();
    expect(facts.length).toBeGreaterThan(20);
    for (const f of facts) {
      expect(f.source).toMatch(/^facts\/[a-z-]+\.md#.+/);
      expect(f.confirmedAt === null || /^\d{4}-\d{2}-\d{2}$/.test(f.confirmedAt)).toBe(true);
      expect(f.content).not.toMatch(/Última confirmación/);
      if (f.content.includes("POR CONFIRMAR")) expect(f.pendingConfirmation).toBe(true);
      if (f.confirmedAt === null) expect(f.pendingConfirmation).toBe(true);
    }
    expect(facts.some((f) => /OPEN-QUESTIONS|QUESTIONNAIRE/.test(f.source))).toBe(false);
    expect(facts.find((f) => f.source === "facts/faq.md#cuánto-cuesta-un-proyecto")?.kind).toBe("price");
    expect(facts.find((f) => f.source === "facts/faq.md#hacen-facturación-electrónica-con-la-dgi")?.kind).toBe("legal");
    const team = facts.filter((f) => f.source === "facts/company.md#el-resto-del-equipo");
    expect(team.length).toBeGreaterThan(0);
    expect(team.every((f) => f.pendingConfirmation)).toBe(true);
    expect(facts.find((f) => f.source === "facts/company.md#datos-generales")).toMatchObject({ confirmedAt: "2026-10-30", pendingConfirmation: false });
  });
});
