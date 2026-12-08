import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { FactRecord, FactsSource } from "../types.js";

// Reads the marketing repo's facts/*.md (customer 1's starting knowledge, and the fallback source).
// One record per heading block (## or ###); a "> ⚠️ POR CONFIRMAR" quote inside a block becomes its own pending record.

// Not facts: the list of gaps and the questionnaire for José.
const SKIP = new Set(["OPEN-QUESTIONS.md", "QUESTIONNAIRE.md"]);
const CONFIRMED = /^\s*(?:-\s*)?Última confirmación:\s*(.+?)\.?\s*$/;
const PENDING_MARK = "POR CONFIRMAR";
// Conservative: anything that smells of money expires at 90 days, of law or tax at 180.
const PRICE = /precio|cuesta|costo|tarifa|descuento|\$\s?\d|\bUSD\b|\bB\/\./i;
const LEGAL = /\bley\b|legal|\bDGI\b|regulaci|normativa|fiscal|impuesto|tributari|factura/i;

/** GitHub-style heading anchor: lowercase, punctuation dropped, spaces to hyphens. */
export const anchorOf = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s/g, "-");

const kindOf = (text: string): FactRecord["kind"] => (PRICE.test(text) ? "price" : LEGAL.test(text) ? "legal" : "general");
const dateOf = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null); // "pendiente" -> null

type Block = { level: number; heading: string; anchor: string; lines: string[]; confirmed?: string | null };

/** Parses one facts file. `file` is the bare name, e.g. "company.md". */
export function parseFacts(file: string, md: string): FactRecord[] {
  const blocks: Block[] = [{ level: 1, heading: "", anchor: "", lines: [] }];
  const seen = new Map<string, number>();
  let fence = false;
  for (const line of md.split("\n")) {
    if (line.startsWith("```")) fence = !fence;
    const h = !fence && /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const base = anchorOf(h[2]!);
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      blocks.push({ level: h[1]!.length, heading: h[2]!.replace(/`/g, "").trim(), anchor: n ? `${base}-${n}` : base, lines: [] });
      continue;
    }
    const block = blocks[blocks.length - 1]!;
    const c = CONFIRMED.exec(line);
    if (c) block.confirmed = dateOf(c[1]!.trim());
    else block.lines.push(line);
  }

  const out: FactRecord[] = [];
  const parents: Block[] = [];
  for (const b of blocks) {
    while (parents.length && parents[parents.length - 1]!.level >= b.level) parents.pop();
    // A block without its own date takes its parent's, then the file's (the h1 block).
    const confirmedAt = b.confirmed !== undefined ? b.confirmed : ([...parents].reverse().find((p) => p.confirmed !== undefined)?.confirmed ?? null);
    parents.push(b);
    if (b.level === 1) continue; // the file intro says how to use the file, it is not a fact

    const topic = [...parents.slice(1, -1).map((p) => p.heading), b.heading].filter(Boolean).join(" > ");
    const source = `facts/${file}#${b.anchor}`;
    const kept: string[] = [];
    const pending: string[] = [];
    let quote: string[] | null = null;
    const flush = () => {
      if (quote) (quote.join(" ").includes(PENDING_MARK) ? pending : kept).push(quote.join("\n"));
      quote = null;
    };
    for (const line of b.lines) {
      if (line.startsWith(">")) (quote ??= []).push(line.replace(/^>\s?/, ""));
      else {
        flush();
        kept.push(line);
      }
    }
    flush();

    const content = kept.join("\n").trim();
    if (content) {
      const kind = kindOf(`${b.heading}\n${content}`);
      // No confirmation date at all counts as unconfirmed too: imported as proposed.
      out.push({ content, source, kind, topic, confirmedAt, pendingConfirmation: confirmedAt === null });
    }
    for (const p of pending) out.push({ content: p.trim(), source, kind: kindOf(`${b.heading}\n${p}`), topic, confirmedAt: null, pendingConfirmation: true });
  }
  return out;
}

/** FactsSource over a facts/ folder. */
export function createFactsSource(dir: string): FactsSource {
  return {
    async load() {
      const files = (await readdir(dir)).filter((f) => f.endsWith(".md") && !SKIP.has(f)).sort();
      return (await Promise.all(files.map(async (f) => parseFacts(f, await readFile(join(dir, f), "utf8"))))).flat();
    },
  };
}
