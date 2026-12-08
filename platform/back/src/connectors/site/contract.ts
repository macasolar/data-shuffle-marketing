// What a git-based site looks like to the connector: its content types, where they live, where images go,
// and the branch prefixes. Read from `.platform/site.json` in the site's repo, or the built-in default for
// Data-Shuffle's Astro site (its src/content.config.ts as of 2026-12-06).
import { parse as parseYaml } from "yaml";
import { z } from "zod";

export type FieldRule = "required" | "optional";

export type ContentTypeContract = {
  name: string; // "post", "service"
  path: string; // folder of the markdown files, no trailing slash
  url: string; // public path with {slug}, e.g. /blog/{slug}/
  imagesPath?: string; // flat folder for new images
  imageRef?: string; // how the frontmatter points at an image, with {name}
  fields: Record<string, FieldRule>;
  schema: z.ZodType; // validates a whole frontmatter, unknown keys rejected
};

export type SiteContract = {
  types: ContentTypeContract[];
  branchPrefixes: { create: string; update: string };
};

// ---------- Default: Data-Shuffle's Astro site ----------

export const PILLARS = ["software-apis-integraciones", "datos", "automatizacion", "linux-cloud"] as const;

// Astro's image() fields hold a relative path to a flat file in src/assets/.
const assetRef = z.string().regex(/^\.\.\/\.\.\/assets\/[^/]+$/, 'una imagen se referencia como "../../assets/<nombre>"');
const date = z.union([z.date(), z.string().regex(/^\d{4}-\d{2}-\d{2}/, "fecha YYYY-MM-DD")]);
const imageNeedsAlt = (o: { image?: unknown; imageAlt?: unknown }) => !o.image || Boolean(o.imageAlt);

const casePart = z
  .object({ title: z.string(), text: z.string(), image: assetRef.optional(), imageAlt: z.string().optional() })
  .strict()
  .refine(imageNeedsAlt, { message: "imageAlt es obligatorio cuando una parte del caso lleva imagen" });

const blogShape = {
  title: z.string(),
  seoTitle: z.string().optional(),
  excerpt: z.string(),
  date,
  updated: date.optional(),
  draft: z.boolean().optional(),
  opening: z.array(z.string()).min(1).max(3).optional(),
  case: z
    .object({
      source: z.string(),
      sector: z.string().optional(),
      label: z.string().optional(),
      title: z.string(),
      intro: casePart,
      problem: casePart,
      solution: casePart,
      outcome: casePart,
    })
    .strict()
    .optional(),
  faq: z.array(z.object({ question: z.string(), answer: z.string() }).strict()).optional(),
  service: z.enum(PILLARS).optional(),
  onPillar: z.boolean().optional(),
  isProject: z.boolean().optional(),
  sector: z.string().optional(),
  onHomepage: z.boolean().optional(),
  order: z.number().optional(),
  quote: z.string().optional(),
  featured: z.boolean().optional(),
  image: assetRef.optional(),
  imageAlt: z.string().optional(),
  caption: z.string().optional(),
  imageTodo: z.string().optional(),
  badge: z.string().optional(),
  tags: z.array(z.string()).optional(),
  href: z.string().optional(),
  linkLabel: z.string().optional(),
};

const blogSchema = z
  .object(blogShape)
  .strict()
  .refine(imageNeedsAlt, { message: "imageAlt es obligatorio cuando se define image" })
  .refine((e) => !e.onPillar || Boolean(e.service), { message: "onPillar requiere que se indique a qué service pertenece" });

const servicesShape = {
  title: z.string(),
  summary: z.string(),
  problem: z.string().optional(),
  tag: z.string().optional(),
  featured: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  problemTags: z.array(z.string()).optional(),
  order: z.number().optional(),
  updated: date.optional(),
  image: assetRef.optional(),
  imageAlt: z.string().optional(),
};

const servicesSchema = z
  .object(servicesShape)
  .strict()
  .refine(imageNeedsAlt, { message: "imageAlt es obligatorio cuando se define image" });

const rulesOf = (shape: Record<string, z.ZodType>): Record<string, FieldRule> =>
  Object.fromEntries(Object.entries(shape).map(([k, s]) => [k, s.safeParse(undefined).success ? "optional" : "required"]));

export const DATA_SHUFFLE_CONTRACT: SiteContract = {
  types: [
    {
      name: "post",
      path: "src/content/blog",
      url: "/blog/{slug}/",
      imagesPath: "src/assets",
      imageRef: "../../assets/{name}",
      fields: rulesOf(blogShape),
      schema: blogSchema,
    },
    {
      name: "service",
      path: "src/content/services",
      url: "/servicios/{slug}/",
      imagesPath: "src/assets",
      imageRef: "../../assets/{name}",
      fields: rulesOf(servicesShape),
      schema: servicesSchema,
    },
  ],
  branchPrefixes: { create: "post/", update: "site/" },
};

// ---------- .platform/site.json ----------

const relPath = z
  .string()
  .regex(/^[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)*$/)
  .refine((p) => !p.split("/").includes(".."));

const SiteJson = z.object({
  types: z
    .array(
      z.object({
        name: z.string().regex(/^[a-z][a-z0-9-]*$/),
        path: relPath,
        url: z.string().startsWith("/").includes("{slug}"),
        imagesPath: relPath.optional(),
        imageRef: z.string().includes("{name}").optional(),
        fields: z.record(z.string(), z.enum(["required", "optional"])),
      }),
    )
    .min(1),
  branchPrefixes: z
    .object({ create: z.string().regex(/^[a-z-]+\/$/), update: z.string().regex(/^[a-z-]+\/$/) })
    .default({ create: "post/", update: "site/" }),
});

/** A strict schema from a site.json field list: required keys present, nothing else allowed. */
function schemaFromFields(fields: Record<string, FieldRule>): z.ZodType {
  const present = z.unknown().refine((v) => v !== undefined, { message: "campo obligatorio" });
  return z.object(Object.fromEntries(Object.entries(fields).map(([k, r]) => [k, r === "required" ? present : z.unknown().optional()]))).strict();
}

/** Parses the repo's `.platform/site.json`. Throws on a malformed contract. */
export function parseSiteJson(text: string): SiteContract {
  const json = SiteJson.parse(parseYaml(text)); // YAML is a superset of JSON
  return {
    branchPrefixes: json.branchPrefixes,
    types: json.types.map((t) => ({ ...t, schema: schemaFromFields(t.fields) })),
  };
}

// ---------- Paths and files ----------

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const IMAGE_NAME = /^[a-z0-9][a-z0-9._-]*\.(?:jpe?g|png|webp|avif|gif|svg)$/;

/**
 * The connector edits content only: markdown under src/content/ and data in src/*.config.ts.
 * Never .astro components, layouts, or the content schema itself (content.config.ts).
 */
export function isEditablePath(path: string): boolean {
  if (path.split("/").some((s) => s === ".." || s === "." || s === "")) return false;
  if (/^src\/content\/.+\.mdx?$/.test(path)) return true;
  return /^src\/[a-z0-9-]+\.config\.ts$/.test(path) && path !== "src/content.config.ts";
}

/** Splits `---\nyaml\n---\nbody`. A file without frontmatter has an empty one. */
export function splitFrontmatter(md: string): { yaml: string; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(md);
  return m ? { yaml: m[1]!, body: m[2]! } : { yaml: "", body: md };
}
