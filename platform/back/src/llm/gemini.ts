// The production LlmClient: Vercel AI SDK with Gemini. One structured call, no tools (guardrail 1).
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import type { LlmClient } from "../engine/types.js";

export function createGeminiClient(apiKey: string): LlmClient {
  const google = createGoogleGenerativeAI({ apiKey });
  return {
    async generate(req) {
      if (req.provider !== "google") throw new Error(`no client for provider ${req.provider}`);
      const result = await generateText({
        model: google(req.model),
        system: req.system,
        prompt: req.prompt,
        output: Output.object({ schema: req.schema }),
        maxOutputTokens: req.maxOutputTokens,
        // The engine owns the retry policy (only transient errors, counted per step).
        maxRetries: 0,
      });
      return {
        object: result.output,
        text: result.text,
        tokensIn: result.usage.inputTokens,
        tokensOut: result.usage.outputTokens,
      };
    },
  };
}
