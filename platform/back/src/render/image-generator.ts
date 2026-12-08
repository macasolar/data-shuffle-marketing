// The production ImageGenerator: a Gemini image model through the AI SDK, same provider setup as llm/gemini.ts.
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateImage, type ImageModel } from "ai";
import type { ImageGenerator } from "../connectors/types.js";
import { PRICES, priceOn, type PriceRow } from "../llm/prices.js";
import { panamaToday } from "../workflows/template.js";

const PROVIDER = "google";

/** Price of one call: the per-image price per image, plus the prompt tokens when both are known. Null without a price. */
export function imageCost(price: PriceRow | undefined, images: number, tokensIn: number | undefined): number | null {
  if (!price || price.usdPerImage == null) return null;
  const prompt = tokensIn != null && price.usdPerMtokIn != null ? (tokensIn * price.usdPerMtokIn) / 1_000_000 : 0;
  return images * price.usdPerImage + prompt;
}

export function createGeminiImageGenerator(
  apiKey: string,
  opts: { imageModel?: (modelId: string) => ImageModel; prices?: PriceRow[]; now?: () => Date } = {},
): ImageGenerator {
  const google = createGoogleGenerativeAI({ apiKey });
  const imageModel = opts.imageModel ?? ((id: string) => google.image(id));
  const prices = opts.prices ?? PRICES;
  const now = opts.now ?? (() => new Date());
  return {
    async generate(req) {
      const result = await generateImage({
        model: imageModel(req.model),
        prompt: req.prompt,
        n: 1,
        aspectRatio: req.aspectRatio,
        // The engine owns the retry policy (only transient errors, counted per step).
        maxRetries: 0,
      });
      // TODO(verify): Gemini returns PNG (result.image.mediaType); the caller stores it as image/png.
      const costUsd = imageCost(priceOn(prices, PROVIDER, req.model, panamaToday(now())), result.images.length, result.usage.inputTokens);
      return { png: Buffer.from(result.image.uint8Array), model: `${PROVIDER}/${req.model}`, costUsd };
    },
  };
}
