// Output schemas a workflow step can name in `output:`. Field names in English, text values in Spanish.
// Shapes are the contract in docs/PLATFORM-BUILD.md ("Output schemas").
import { z } from "zod";

export const Claim = z.object({ text: z.string(), kbEntryIds: z.array(z.string()) });
export const KbProposal = z.object({ content: z.string(), reason: z.string() });
export const Gap = z.object({ claim: z.string(), reason: z.string() });

export const NETWORKS = ["linkedin", "instagram", "facebook", "gbp"] as const;
export const Network = z.enum(NETWORKS);

export const CTAS = ["diagnostico", "articulo", "pregunta-diagnostica", "guardar"] as const;
// The v1 names stay valid: released workflow versions render with them. The v2 names are in
// brand/templates/README.md ("Plantillas v2"); "carousel" is the cover/slide/close family.
export const TEMPLATES = [
  "linkedin",
  "instagram",
  "instagram-carousel",
  "google",
  "linkedin-v2",
  "instagram-v2",
  "google-v2",
  "carousel",
  "case-card",
  "testimonial",
  "big-number",
  "before-after",
  "question",
] as const;

export const SocialPost = z.object({
  network: Network,
  postType: z.string(), // e.g. caso, dato, pregunta, objecion, detras-de-camaras
  hookOptions: z.array(z.string().max(110)).length(3),
  text: z.string(), // final copy, starting with the chosen hook
  cta: z.enum(CTAS), // one of the closing CTAs listed in the prompt
  hashtags: z.array(z.string()), // without "#": the scheduler adds it
  template: z.enum(TEMPLATES), // brand/templates/<name>.html
  templateFields: z.record(z.string(), z.string()),
  slides: z.array(z.object({ title: z.string(), body: z.string() })).optional(), // carousel only
  altText: z.string(),
  imagePrompt: z.string().optional(),
  firstComment: z.string().optional(),
  linkTarget: z.string().optional(), // a path or URL on the tenant's site; code adds UTM and ref
  claims: z.array(Claim),
});

export const SocialPostsOutput = z.object({
  posts: z.array(SocialPost),
  gaps: z.array(Gap),
  kbProposals: z.array(KbProposal),
  questionsForReviewer: z.array(z.string()),
});

export const ArticleOutput = z.object({
  slug: z.string(),
  frontmatter: z.record(z.string(), z.unknown()), // validated by the site connector
  body: z.string(), // markdown
  images: z.array(
    z.object({
      filename: z.string(),
      role: z.enum(["header", "case", "body"]),
      prompt: z.string(),
      alt: z.string(),
      caption: z.string(),
    }),
  ),
  internalLinks: z.array(z.string()),
  claims: z.array(Claim),
  gaps: z.array(Gap),
  kbProposals: z.array(KbProposal),
  questionsForReviewer: z.array(z.string()),
});

const Severity = z.enum(["high", "medium", "low"]);

export const ReviewOutput = z.object({
  verdict: z.enum(["pass", "fix", "fail"]),
  issues: z.array(z.object({ severity: Severity, where: z.string(), problem: z.string(), suggestion: z.string() })),
});

export const WeeklyPlanOutput = z.object({
  slots: z.array(
    z.object({
      date: z.string(),
      network: z.string(),
      pillar: z.string(),
      topic: z.string(),
      source: z.string(),
      workflowId: z.string(),
      postType: z.string().optional(), // v1 plans may carry these inside topic
      cta: z.string().optional(),
    }),
  ),
});

export const AuditOutput = z.object({
  score: z.number().min(0).max(100),
  summary: z.string(),
  publicTeaser: z.string(), // shown right away to a prospect
  servicesMatched: z.array(z.string()), // tenant services that fix the findings
  deliveryMessage: z.string(), // WhatsApp message sending the full report
  findings: z.array(
    z.object({
      area: z.string(),
      severity: Severity,
      finding: z.string(),
      evidence: z.string(),
      recommendation: z.string(),
      setupSteps: z.array(z.string()),
    }),
  ),
});

// presence-fields: texts ready to paste into a profile field, gaps named instead of invented.
export const PresenceFieldsOutput = z.object({
  resumen: z.string(),
  campos: z.array(
    z.object({
      campo: z.string(),
      texto: z.string(),
      limite: z.number().int().positive().nullable(), // max characters the guide gives, null when none
      nota: z.string(),
    }),
  ),
  faltantes: z.array(z.object({ dato: z.string(), motivo: z.string() })),
});

// presence-task: what to do for this business in a task with no text fields, and the texts it needs.
export const PresenceTaskOutput = z.object({
  resumen: z.string(),
  pasos: z.array(z.string()),
  textos: z.array(z.object({ titulo: z.string(), texto: z.string() })),
  faltan: z.array(z.string()),
});

// presence-plan: which guide tasks this business needs, in stages, each with the reason.
export const PresencePlanOutput = z.object({
  resumen: z.string(), // where the business stands online, two to four sentences
  prioridad: z.string(), // the one thing to focus on now
  etapas: z.array(
    z.object({
      titulo: z.string(),
      objetivo: z.string(),
      tareas: z.array(z.object({ id: z.string(), motivo: z.string() })), // id: a task id from the catalogue
    }),
  ),
  faltantes: z.array(z.object({ dato: z.string(), motivo: z.string() })),
});

/** The closed set of schemas a workflow.yaml may reference by name. */
export const OUTPUT_SCHEMAS = {
  SocialPostsOutput,
  ArticleOutput,
  ReviewOutput,
  WeeklyPlanOutput,
  AuditOutput,
  PresenceFieldsOutput,
  PresenceTaskOutput,
  PresencePlanOutput,
} as const;
export type OutputSchemaName = keyof typeof OUTPUT_SCHEMAS;

export type SocialPostsOutput = z.infer<typeof SocialPostsOutput>;
export type SocialPost = z.infer<typeof SocialPost>;
export type ArticleOutput = z.infer<typeof ArticleOutput>;
export type ReviewOutput = z.infer<typeof ReviewOutput>;
export type WeeklyPlanOutput = z.infer<typeof WeeklyPlanOutput>;
export type AuditOutput = z.infer<typeof AuditOutput>;
export type PresenceFieldsOutput = z.infer<typeof PresenceFieldsOutput>;
export type PresenceTaskOutput = z.infer<typeof PresenceTaskOutput>;
export type PresencePlanOutput = z.infer<typeof PresencePlanOutput>;
export type ClaimT = z.infer<typeof Claim>;

// Input form fields: the portal renders a form from these.
export const InputField = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]*$/, "field names are lowercase identifiers"),
  label: z.string(),
  type: z.enum(["text", "textarea", "number", "url", "date", "select", "multiselect", "boolean"]),
  required: z.boolean().optional(),
  options: z.array(z.union([z.string(), z.object({ value: z.string(), label: z.string() })])).optional(),
  help: z.string().optional(),
  default: z.unknown().optional(),
});
export type InputField = z.infer<typeof InputField>;

/** Validator for a job's input, built from the workflow's fields. Unknown keys are rejected. */
const optionValues = (f: InputField) => (f.options ?? []).map((o) => (typeof o === "string" ? o : o.value)) as [string, ...string[]];

export function inputSchema(fields: InputField[]) {
  const shape: Record<string, z.ZodType> = {};
  for (const f of fields) {
    let t: z.ZodType;
    switch (f.type) {
      case "number":
        t = z.number();
        break;
      case "boolean":
        t = z.boolean();
        break;
      case "url":
        t = z.url();
        break;
      case "date":
        t = z.iso.date();
        break;
      case "select":
        t = f.options?.length ? z.enum(optionValues(f)) : z.string();
        break;
      case "multiselect":
        t = z.array(f.options?.length ? z.enum(optionValues(f)) : z.string());
        if (f.required) t = (t as z.ZodArray<z.ZodString>).min(1);
        break;
      default:
        t = f.required ? z.string().trim().min(1) : z.string();
    }
    shape[f.name] = f.required ? t : t.optional();
  }
  return z.strictObject(shape);
}
