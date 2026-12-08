import type { StepKind } from "../../workflows/loader.js";
import type { StepHandler } from "../types.js";
import { approval } from "./approval.js";
import { auditFetch } from "./audit-fetch.js";
import { check } from "./check.js";
import { imageGenerate } from "./image-generate.js";
import { kbPropose } from "./kb-propose.js";
import { kbRetrieve } from "./kb-retrieve.js";
import { llm, llmReview } from "./llm.js";
import { metricoolSchedule } from "./metricool-schedule.js";
import { metricsFetch } from "./metrics-fetch.js";
import { renderStep } from "./render.js";
import { siteList } from "./site-list.js";
import { sitePropose } from "./site-propose.js";
import { urlFetch } from "./url-fetch.js";

export const HANDLERS: Record<StepKind, StepHandler> = {
  "kb-retrieve": kbRetrieve,
  llm,
  "llm-review": llmReview,
  check,
  render: renderStep,
  "image-generate": imageGenerate,
  approval,
  "metricool-schedule": metricoolSchedule,
  "site-propose": sitePropose,
  "site-list": siteList,
  "kb-propose": kbPropose,
  "metrics-fetch": metricsFetch,
  "audit-fetch": auditFetch,
  "url-fetch": urlFetch,
};
