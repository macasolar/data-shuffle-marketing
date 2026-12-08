// SiteConnector for a site that lives in a GitHub repo (Data-Shuffle's Astro site first).
// It only proposes: a branch and a pull request that CI checks and a person merges. Never a push to the
// base branch, never a merge. New posts add files only; page edits touch content files only.
import { Octokit } from "@octokit/rest";
import { parseDocument, parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { z } from "zod";
import { StepError } from "../../engine/types.js";
import type { Tenant } from "../../engine/types.js";
import type { ChangeRequest, ChangeStatus, ContentChange, ContentItem, ContentRef, ListedPost, SiteConnector } from "../types.js";
import {
  DATA_SHUFFLE_CONTRACT,
  IMAGE_NAME,
  isEditablePath,
  parseSiteJson,
  SLUG,
  splitFrontmatter,
  type ContentTypeContract,
  type SiteContract,
} from "./contract.js";

export type GitHubSiteConfig = { owner: string; repo: string; baseBranch?: string };

const CONTRACT_PATH = ".platform/site.json";
const FAILED_CONCLUSIONS = new Set(["failure", "timed_out", "cancelled", "action_required", "startup_failure"]);

const status404 = (e: unknown) => (e as { status?: number } | null)?.status === 404;
const status422 = (e: unknown) => (e as { status?: number } | null)?.status === 422;

/** Issues of a failed frontmatter validation, one line each, for the reviewer. */
function issuesText(err: z.ZodError): string {
  return err.issues.map((i) => `${i.path.join(".") || "(frontmatter)"}: ${i.message}`).join("; ");
}

export function createGitHubSite(octokit: Octokit, cfg: GitHubSiteConfig, fallback: SiteContract = DATA_SHUFFLE_CONTRACT): SiteConnector {
  const { owner, repo } = cfg;
  let baseP: Promise<string> | undefined;
  let contractP: Promise<SiteContract> | undefined;

  const base = () => (baseP ??= cfg.baseBranch ? Promise.resolve(cfg.baseBranch) : octokit.rest.repos.get({ owner, repo }).then((r) => r.data.default_branch));

  /** A text file on the base branch, or undefined when it does not exist. */
  async function readFile(path: string): Promise<string | undefined> {
    try {
      const { data } = await octokit.rest.repos.getContent({ owner, repo, path, ref: await base() });
      if (Array.isArray(data) || data.type !== "file") throw new StepError(`${path} no es un archivo`);
      return Buffer.from(data.content, "base64").toString("utf8");
    } catch (e) {
      if (status404(e)) return undefined;
      throw e;
    }
  }

  const contract = () =>
    (contractP ??= readFile(CONTRACT_PATH).then((text) => {
      if (text === undefined) return fallback;
      try {
        return parseSiteJson(text);
      } catch (e) {
        throw new StepError(`${CONTRACT_PATH} no es válido: ${e instanceof z.ZodError ? issuesText(e) : String(e)}`);
      }
    }));

  async function typeOf(name: string): Promise<ContentTypeContract> {
    const t = (await contract()).types.find((x) => x.name === name);
    if (!t) throw new StepError(`el sitio no tiene el tipo de contenido "${name}"`);
    return t;
  }

  function pathOf(t: ContentTypeContract, slug: string): string {
    if (!SLUG.test(slug)) throw new StepError(`slug no válido: "${slug}"`);
    return `${t.path}/${slug}.md`;
  }

  const urlOf = (t: ContentTypeContract, slug: string) => t.url.replace("{slug}", slug);

  function validate(t: ContentTypeContract, fm: Record<string, unknown>) {
    const r = t.schema.safeParse(fm);
    if (!r.success) throw new StepError(`frontmatter no válido para "${t.name}": ${issuesText(r.error)}`);
  }

  /** An image of a new post: a bare name or a path in the type's images folder, always flat there. */
  function imagePath(t: ContentTypeContract, p: string): string {
    if (!t.imagesPath) throw new StepError(`el tipo "${t.name}" no admite imágenes`);
    const name = p.startsWith(`${t.imagesPath}/`) ? p.slice(t.imagesPath.length + 1) : p;
    if (!IMAGE_NAME.test(name)) throw new StepError(`nombre de imagen no permitido: "${p}" (minúsculas, sin carpetas, jpg/png/webp/avif/gif/svg)`);
    return `${t.imagesPath}/${name}`;
  }

  const toRequest = (pr: { number: number; html_url: string; head: { ref: string } }): ChangeRequest => ({
    id: String(pr.number),
    url: pr.html_url,
    branch: pr.head.ref,
  });

  /**
   * The proposal already made on this branch, if any: its open PR, else its newest merged one, else a
   * new PR for a branch left without one (a crash between creating the branch and opening the PR).
   * A PR closed without merging was rejected: it is reported as such, never as a live proposal.
   */
  async function findProposal(branch: string, title: string, body: string): Promise<ChangeRequest | null> {
    const { data: prs } = await octokit.rest.pulls.list({ owner, repo, head: `${owner}:${branch}`, state: "all", per_page: 10 });
    const pr = prs.find((p) => p.state === "open") ?? prs.find((p) => p.merged_at);
    if (pr) return toRequest(pr);
    const closed = prs[0];
    if (closed) throw new StepError(`la propuesta ${closed.html_url} (rama ${branch}) se cerró sin mezclar, fue rechazada: cambie el slug`);
    try {
      await octokit.rest.git.getRef({ owner, repo, ref: `heads/${branch}` });
    } catch (e) {
      if (status404(e)) return null;
      throw e;
    }
    const { data } = await octokit.rest.pulls.create({ owner, repo, head: branch, base: await base(), title, body });
    return toRequest(data);
  }

  /** One commit on a new branch from the base branch, through the git data API, then the PR. */
  async function commitAndOpen(q: { branch: string; files: { path: string; contentBase64: string }[]; message: string; title: string; body: string }) {
    const baseBranch = await base();
    const { data: ref } = await octokit.rest.git.getRef({ owner, repo, ref: `heads/${baseBranch}` });
    const { data: baseCommit } = await octokit.rest.git.getCommit({ owner, repo, commit_sha: ref.object.sha });
    const tree = [];
    for (const f of q.files) {
      const { data: blob } = await octokit.rest.git.createBlob({ owner, repo, content: f.contentBase64, encoding: "base64" });
      tree.push({ path: f.path, mode: "100644" as const, type: "blob" as const, sha: blob.sha });
    }
    const { data: newTree } = await octokit.rest.git.createTree({ owner, repo, base_tree: baseCommit.tree.sha, tree });
    const { data: commit } = await octokit.rest.git.createCommit({ owner, repo, message: q.message, tree: newTree.sha, parents: [ref.object.sha] });
    try {
      await octokit.rest.git.createRef({ owner, repo, ref: `refs/heads/${q.branch}`, sha: commit.sha });
    } catch (e) {
      // A concurrent retry created the branch first: return its proposal instead of a second one.
      if (status422(e)) {
        const found = await findProposal(q.branch, q.title, q.body);
        if (found) return found;
      }
      throw e;
    }
    const { data: pr } = await octokit.rest.pulls.create({ owner, repo, head: q.branch, base: baseBranch, title: q.title, body: q.body });
    return toRequest(pr);
  }

  async function proposeCreate(c: Extract<ContentChange, { action: "create" }>): Promise<ChangeRequest> {
    const t = await typeOf(c.type);
    const mdPath = pathOf(t, c.slug);
    const branch = `${(await contract()).branchPrefixes.create}${c.slug}`;
    const title = `Post: ${c.slug}`;
    const body = [
      `Artículo nuevo propuesto por la plataforma: \`${mdPath}\`.`,
      "",
      "Solo agrega archivos nuevos (el artículo y sus imágenes). Se publica cuando una persona hace merge.",
    ].join("\n");

    const existing = await findProposal(branch, title, body);
    if (existing) return existing;

    validate(t, c.frontmatter);
    const files = [
      { path: mdPath, contentBase64: Buffer.from(`---\n${stringifyYaml(c.frontmatter)}---\n\n${c.body.trim()}\n`).toString("base64") },
      ...c.files.map((f) => ({ path: imagePath(t, f.path), contentBase64: f.contentBase64 })),
    ];
    const paths = files.map((f) => f.path);
    const dup = paths.find((p, i) => paths.indexOf(p) !== i);
    if (dup) throw new StepError(`archivo repetido en la propuesta: ${dup}`);
    // New files only: a post PR never edits something already published (CI's "Post PR shape" checks it too).
    for (const p of paths) {
      if (await exists(p)) throw new StepError(`${p} ya existe en ${await base()}: una propuesta de post solo agrega archivos nuevos`);
    }
    return commitAndOpen({ branch, files, message: `feat(blog): add post ${c.slug}`, title, body });
  }

  async function proposeUpdate(c: Extract<ContentChange, { action: "update" }>): Promise<ChangeRequest> {
    const t = await typeOf(c.ref.type);
    const path = pathOf(t, c.ref.id);
    if (!isEditablePath(path)) throw new StepError(`ruta no editable por la plataforma: ${path}`);
    const branch = `${(await contract()).branchPrefixes.update}${t.name}-${c.ref.id}`;
    const title = `Contenido: ${t.name} ${c.ref.id}`;
    const body = [`Edición de contenido propuesta por la plataforma: \`${path}\`.`, "", "Revise el diff antes de hacer merge."].join("\n");

    const existing = await findProposal(branch, title, body);
    if (existing) return existing;

    const current = await readFile(path);
    if (current === undefined) throw new StepError(`${path} no existe en ${await base()}`);
    const parts = splitFrontmatter(current);
    // parseDocument keeps the file's comments and key order; only the patched keys change.
    const doc = parseDocument(parts.yaml);
    for (const [k, v] of Object.entries(c.frontmatter ?? {})) doc.set(k, v);
    validate(t, (doc.toJS() ?? {}) as Record<string, unknown>);
    const body2 = c.body === undefined ? parts.body : `\n${c.body.trim()}\n`;
    const text = `---\n${doc.toString()}---\n${body2}`;
    return commitAndOpen({
      branch,
      files: [{ path, contentBase64: Buffer.from(text).toString("base64") }],
      message: `docs(content): update ${path}`,
      title,
      body,
    });
  }

  async function exists(path: string): Promise<boolean> {
    try {
      await octokit.rest.repos.getContent({ owner, repo, path, ref: await base() });
      return true;
    } catch (e) {
      if (status404(e)) return false;
      throw e;
    }
  }

  return {
    capabilities: { pages: true, posts: true, media: true, checks: true },

    async describe() {
      const c = await contract();
      return {
        types: c.types.map((t) => ({ name: t.name, path: t.path, fields: t.fields, imagesPath: t.imagesPath })),
        branchPrefixes: c.branchPrefixes,
      };
    },

    async list(type) {
      const t = await typeOf(type);
      let entries;
      try {
        ({ data: entries } = await octokit.rest.repos.getContent({ owner, repo, path: t.path, ref: await base() }));
      } catch (e) {
        if (status404(e)) return [];
        throw e;
      }
      if (!Array.isArray(entries)) throw new StepError(`${t.path} no es una carpeta`);
      // Files directly in the folder only: drafts live in a subfolder (draft/) and are skipped with it.
      const files = entries.filter((e) => e.type === "file" && /\.md$/.test(e.name));
      const items = await Promise.all(
        files.map(async (f): Promise<ListedPost | null> => {
          const slug = f.name.replace(/\.md$/, "");
          const text = await readFile(`${t.path}/${f.name}`);
          if (text === undefined) return null;
          return listedFrom(t.name, slug, urlOf(t, slug), text);
        }),
      );
      return items.filter((x): x is ListedPost => x !== null && x.draft !== true);
    },

    async get(ref: ContentRef): Promise<ContentItem> {
      const t = await typeOf(ref.type);
      const path = pathOf(t, ref.id);
      const text = await readFile(path);
      if (text === undefined) throw new StepError(`${path} no existe`);
      const { yaml, body } = splitFrontmatter(text);
      const frontmatter = (parseYaml(yaml) ?? {}) as Record<string, unknown>;
      return { type: t.name, id: ref.id, url: urlOf(t, ref.id), title: typeof frontmatter.title === "string" ? frontmatter.title : undefined, frontmatter, body };
    },

    async propose(changes) {
      if (changes.length !== 1) throw new StepError("una propuesta lleva exactamente un cambio");
      const c = changes[0]!;
      return c.action === "create" ? proposeCreate(c) : proposeUpdate(c);
    },

    async status(id): Promise<ChangeStatus> {
      const { data: pr } = await octokit.rest.pulls.get({ owner, repo, pull_number: Number(id) });
      if (pr.merged) return "merged";
      if (pr.state === "closed") return "rejected";
      const { data } = await octokit.rest.checks.listForRef({ owner, repo, ref: pr.head.sha, per_page: 100 });
      return data.check_runs.some((r) => r.conclusion && FAILED_CONCLUSIONS.has(r.conclusion)) ? "checks_failed" : "open";
    },
  };
}

/** The list() view of one markdown file: what a new article needs to choose its internal links. */
export function listedFrom(type: string, slug: string, url: string, text: string): ListedPost {
  let fm: Record<string, unknown> = {};
  try {
    fm = (parseYaml(splitFrontmatter(text).yaml) ?? {}) as Record<string, unknown>;
  } catch {
    // A post whose frontmatter does not parse is listed by slug only; the site's own CI reports it.
  }
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const opening = Array.isArray(fm.opening) ? str(fm.opening[0]) : str(fm.opening);
  const faq = Array.isArray(fm.faq)
    ? fm.faq.flatMap((q: unknown) => {
        const o = q as { question?: unknown; answer?: unknown } | null;
        return o && typeof o.question === "string" && typeof o.answer === "string" ? [{ question: o.question, answer: o.answer }] : [];
      })
    : undefined;
  const c = fm.case as { title?: unknown; sector?: unknown } | undefined;
  const date = fm.date instanceof Date ? fm.date.toISOString().slice(0, 10) : str(fm.date)?.slice(0, 10);
  return {
    type,
    id: slug,
    url,
    title: str(fm.title),
    excerpt: str(fm.excerpt),
    service: str(fm.service),
    draft: fm.draft === true,
    opening: opening?.trim(),
    faq,
    case: typeof c?.title === "string" ? (str(c.sector) ? `${c.title} (${str(c.sector)})` : c.title) : undefined,
    publishedAt: date,
  };
}

// ---------- Per-tenant factory ----------

/** settings.site of a tenant. tokenEnv names the env var holding the token; the token itself is never stored. */
export const GitHubSiteSettings = z.object({
  kind: z.literal("github").default("github"),
  owner: z.string().regex(/^[A-Za-z0-9_.-]+$/),
  repo: z.string().regex(/^[A-Za-z0-9_.-]+$/),
  baseBranch: z.string().regex(/^[A-Za-z0-9_./-]+$/).optional(),
  // Restricted to GITHUB_TOKEN_*, so a tenant setting can never send another secret to GitHub.
  tokenEnv: z.string().regex(/^GITHUB_TOKEN_[A-Z0-9_]+$/),
});

/**
 * deps.site: one connector per tenant, built on first use from the tenant's settings.site.
 * Lazy because deps.site is synchronous and the settings live in the database.
 */
export function githubSiteFor(
  getTenant: (id: string) => Promise<Tenant | undefined>,
  env: NodeJS.ProcessEnv = process.env,
  makeOctokit: (auth: string) => Octokit = (auth) => new Octokit({ auth, userAgent: "dsm-site-connector" }),
): (tenantId: string) => SiteConnector {
  return (tenantId) => {
    let inner: Promise<SiteConnector> | undefined;
    const get = () =>
      (inner ??= (async () => {
        const tenant = await getTenant(tenantId);
        const parsed = GitHubSiteSettings.safeParse(tenant?.settings.site);
        if (!parsed.success) throw new StepError(`el cliente no tiene settings.site válido (owner, repo, tokenEnv GITHUB_TOKEN_*): ${issuesText(parsed.error)}`);
        const s = parsed.data;
        const token = env[s.tokenEnv];
        if (!token) throw new StepError(`${s.tokenEnv} no está definida en el entorno`);
        return createGitHubSite(makeOctokit(token), { owner: s.owner, repo: s.repo, baseBranch: s.baseBranch });
      })());
    return {
      capabilities: { pages: true, posts: true, media: true, checks: true },
      describe: async () => (await get()).describe(),
      list: async (type) => (await get()).list(type),
      get: async (ref) => (await get()).get(ref),
      propose: async (changes) => (await get()).propose(changes),
      status: async (id) => (await get()).status(id),
    };
  };
}
