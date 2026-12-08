// Dated prices per model, seeded into dsm_model_prices (seed.ts). Standard paid tier, USD.
// Source: Google's official Gemini API pricing page, read 2026-12-05
// (https://ai.google.dev/gemini-api/docs/pricing redirects to https://aistudio.google.com/docs/pricing).
// A model missing here has cost null in the ledger: never guessed.
export const PRICING_SOURCE_URL = "https://aistudio.google.com/docs/pricing";

export type PriceRow = {
  provider: string;
  model: string;
  validFrom: string; // YYYY-MM-DD
  usdPerMtokIn: number | null;
  usdPerMtokOut: number | null;
  usdPerImage: number | null;
  sourceUrl: string;
};

const row = (model: string, validFrom: string, inp: number | null, out: number | null, img: number | null = null): PriceRow => ({
  provider: "google",
  model,
  validFrom,
  usdPerMtokIn: inp,
  usdPerMtokOut: out,
  usdPerImage: img,
  sourceUrl: PRICING_SOURCE_URL,
});

export const PRICES: PriceRow[] = [
  // The page lists $0.75 / $3.75 through 2026-12-31 and $1.50 / $7.50 from 2027-01-01.
  row("gemini-3.8-flash", "2026-12-05", 0.75, 3.75),
  row("gemini-3.8-flash", "2027-01-01", 1.5, 7.5),
  row("gemini-3.5-flash-lite", "2026-12-05", 0.3, 2.5),
  // Text in $1.50, text and thinking out $7.50 per 1M tokens; $0.0336 per image at 1K.
  row("gemini-nano-banana-2.1", "2026-12-05", 1.5, 7.5, 0.0336),
];

/** The price row in force on `day` for a model, or undefined. Rows may be in any order. */
export function priceOn(rows: PriceRow[], provider: string, model: string, day: string): PriceRow | undefined {
  return rows
    .filter((r) => r.provider === provider && r.model === model && r.validFrom <= day)
    .sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
}

/** Cost of a call from the tokens the SDK reported; null when the price or the usage is unknown. */
export function tokenCost(price: PriceRow | undefined, tokensIn: number | undefined, tokensOut: number | undefined): number | null {
  if (!price || price.usdPerMtokIn == null || price.usdPerMtokOut == null || tokensIn == null || tokensOut == null) return null;
  return (tokensIn * price.usdPerMtokIn + tokensOut * price.usdPerMtokOut) / 1_000_000;
}
