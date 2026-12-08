import { readFileSync } from "node:fs";
import type { Octokit } from "@octokit/rest";
import { describe, expect, test } from "vitest";
import { parse as parseYaml } from "yaml";
import { DATA_SHUFFLE_CONTRACT, isEditablePath, splitFrontmatter } from "../../src/connectors/site/contract.js";
import { createGitHubSite, githubSiteFor } from "../../src/connectors/site/github.js";
import { StepError, type Tenant } from "../../src/engine/types.js";

const FIXTURE = readFileSync(new URL("./fixtures/post-respaldos.md", import.meta.url), "utf8");
const B64 = (s: string) => Buffer.from(s).toString("base64");
const err = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });

type Pr = { number: number; html_url: string; head: { ref: string; sha: string }; base: string; title: string; state: "open" | "closed"; merged: boolean };

/** An in-memory GitHub repo with just the endpoints the connector calls. */
function fakeGitHub(files: Record<string, string>) {
  const s = {
    files: new Map(Object.entries(files)),
    refs: new Map([["heads/master", "c0"]]),
    commits: new Map<string, { tree: string; parents: string[]; message: string }>([["c0", { tree: "t0", parents: [], message: "init" }]]),
    blobs: new Map<string, string>(),
    trees: new Map<string, { base: string; entries: { path: string; sha: string }[] }>(),
    prs: [] as Pr[],
    checks: new Map<string, { conclusion: string | null }[]>(),
    calls: [] as string[],
  };
  const rest = {
    repos: {
      get: async () => ({ data: { default_branch: "master" } }),
      getContent: async ({ path, ref }: { path: string; ref: string }) => {
        s.calls.push(`getContent ${path}@${ref}`);
        const file = s.files.get(path);
        if (file !== undefined) return { data: { type: "file", name: path.split("/").pop(), content: B64(file) } };
        const prefix = `${path}/`;
        const kids = [...s.files.keys()].filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length));
        if (!kids.length) throw err(404);
        const seen = new Map(kids.map((k) => [k.split("/")[0]!, k.includes("/") ? "dir" : "file"]));
        return { data: [...seen].map(([name, type]) => ({ name, type, path: `${prefix}${name}` })) };
      },
    },
    git: {
      getRef: async ({ ref }: { ref: string }) => {
        const sha = s.refs.get(ref);
        if (!sha) throw err(404);
        return { data: { object: { sha } } };
      },
      getCommit: async ({ commit_sha }: { commit_sha: string }) => ({ data: { tree: { sha: s.commits.get(commit_sha)!.tree } } }),
      createBlob: async ({ content }: { content: string }) => {
        const sha = `b${s.blobs.size}`;
        s.blobs.set(sha, Buffer.from(content, "base64").toString("utf8"));
        return { data: { sha } };
      },
      createTree: async ({ base_tree, tree }: { base_tree: string; tree: { path: string; sha: string }[] }) => {
        const sha = `t${s.trees.size + 1}`;
        s.trees.set(sha, { base: base_tree, entries: tree.map((t) => ({ path: t.path, sha: t.sha })) });
        return { data: { sha } };
      },
      createCommit: async ({ tree, parents, message }: { tree: string; parents: string[]; message: string }) => {
        const sha = `c${s.commits.size}`;
        s.commits.set(sha, { tree, parents, message });
        return { data: { sha } };
      },
      createRef: async ({ ref, sha }: { ref: string; sha: string }) => {
        s.calls.push(`createRef ${ref}`);
        const key = ref.replace(/^refs\//, "");
        if (s.refs.has(key)) throw err(422);
        s.refs.set(key, sha);
        return { data: {} };
      },
    },
    pulls: {
      list: async ({ head, state }: { head: string; state: string }) => ({
        data: s.prs
          .filter((p) => `o:${p.head.ref}` === head && (state === "all" || p.state === state))
          .map((p) => ({ ...p, merged_at: p.merged ? "2026-12-01T00:00:00Z" : null }))
          .reverse(),
      }),
      create: async ({ head, base, title }: { head: string; base: string; title: string }) => {
        const pr: Pr = { number: s.prs.length + 1, html_url: `https://github.com/o/r/pull/${s.prs.length + 1}`, head: { ref: head, sha: s.refs.get(`heads/${head}`)! }, base, title, state: "open", merged: false };
        s.prs.push(pr);
        return { data: pr };
      },
      get: async ({ pull_number }: { pull_number: number }) => ({ data: s.prs[pull_number - 1]! }),
    },
    checks: {
      listForRef: async ({ ref }: { ref: string }) => ({ data: { check_runs: s.checks.get(ref) ?? [] } }),
    },
  };
  return { octokit: { rest } as unknown as Octokit, s };
}

const SLUG = "facturas-sin-digitar";
const goodFrontmatter = () => ({
  title: "Facturas que no hay que digitar",
  excerpt: "Qué cambia cuando las facturas llegan solas al sistema.",
  date: "2026-12-06",
  draft: false,
  service: "automatizacion",
  image: "../../assets/facturas-cabecera.jpg",
  imageAlt: "Una pila de facturas junto a una pantalla",
  opening: ["Primer párrafo.", "Segundo párrafo."],
  faq: [{ question: "¿Sirve para pymes?", answer: "Sí." }],
});
const create = (over: Record<string, unknown> = {}, files = [{ path: "facturas-cabecera.jpg", contentBase64: B64("jpg") }]) => ({
  action: "create" as const,
  type: "post",
  slug: SLUG,
  frontmatter: { ...goodFrontmatter(), ...over },
  body: "## Un título\n\nTexto.",
  files,
});

const repoFiles = () => ({
  "src/content/blog/respaldos-que-si-funcionan.md": FIXTURE,
  "src/content/blog/oculto.md": "---\ntitle: Oculto\nexcerpt: x\ndate: 2026-01-01\ndraft: true\n---\nx",
  "src/content/blog/draft/borrador.md": "---\ntitle: Borrador\nexcerpt: x\ndate: 2026-01-01\n---\nx",
  "src/assets/existente.jpg": "jpg",
});

describe("github site connector", () => {
  test("the default contract accepts a real published post and rejects unknown keys", () => {
    const schema = DATA_SHUFFLE_CONTRACT.types[0]!.schema;
    expect(schema.safeParse(parseYaml(splitFrontmatter(FIXTURE).yaml)).success).toBe(true);
    expect(schema.safeParse({ ...goodFrontmatter(), entrada: ["x"] }).success).toBe(false);
    expect(schema.safeParse({ ...goodFrontmatter(), excerpt: undefined }).success).toBe(false);
    expect(schema.safeParse({ ...goodFrontmatter(), service: "datos " }).success).toBe(false);
    expect(schema.safeParse({ ...goodFrontmatter(), imageAlt: undefined }).success).toBe(false);
    expect(schema.safeParse({ ...goodFrontmatter(), image: "src/assets/x.jpg" }).success).toBe(false);
    expect(DATA_SHUFFLE_CONTRACT.types[0]!.fields).toMatchObject({ title: "required", excerpt: "required", date: "required", faq: "optional" });
  });

  test("list(post) parses published posts and skips drafts", async () => {
    const { octokit } = fakeGitHub(repoFiles());
    const items = await createGitHubSite(octokit, { owner: "o", repo: "r" }).list("post");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      type: "post",
      id: "respaldos-que-si-funcionan",
      url: "/blog/respaldos-que-si-funcionan/",
      title: "Un respaldo que nunca se restauró no es un respaldo",
      service: "linux-cloud",
      draft: false,
      case: "Ocho meses de respaldos correctos de una carpeta que ya no tenía nada (Clínica dental, Ciudad de Panamá)",
      publishedAt: "2026-10-22",
    });
    expect(items[0]!.opening).toMatch(/^Cuando preguntamos por los respaldos/);
    expect(items[0]!.faq).toHaveLength(2);
  });

  test("propose(create) adds only new files on post/<slug>, in one commit, then opens a PR", async () => {
    const { octokit, s } = fakeGitHub(repoFiles());
    const cr = await createGitHubSite(octokit, { owner: "o", repo: "r", baseBranch: "master" }).propose([create()]);
    expect(cr).toEqual({ id: "1", url: "https://github.com/o/r/pull/1", branch: `post/${SLUG}` });
    expect(s.refs.get(`heads/post/${SLUG}`)).toBeDefined();
    expect(s.refs.get("heads/master")).toBe("c0"); // base untouched
    const commit = s.commits.get(s.refs.get(`heads/post/${SLUG}`)!)!;
    expect(commit.parents).toEqual(["c0"]);
    const tree = s.trees.get(commit.tree)!;
    expect(tree.base).toBe("t0");
    expect(tree.entries.map((e) => e.path)).toEqual([`src/content/blog/${SLUG}.md`, "src/assets/facturas-cabecera.jpg"]);
    const md = s.blobs.get(tree.entries[0]!.sha)!;
    expect(parseYaml(splitFrontmatter(md).yaml)).toMatchObject({ title: "Facturas que no hay que digitar", service: "automatizacion" });
    expect(s.prs[0]).toMatchObject({ base: "master", head: { ref: `post/${SLUG}` } });
  });

  test("propose is idempotent per slug: an open PR or a branch without one is returned, never duplicated", async () => {
    const { octokit, s } = fakeGitHub(repoFiles());
    const site = createGitHubSite(octokit, { owner: "o", repo: "r" });
    const a = await site.propose([create()]);
    const b = await site.propose([create()]);
    expect(b).toEqual(a);
    expect(s.prs).toHaveLength(1);
    expect(s.calls.filter((c) => c.startsWith("createRef"))).toHaveLength(1);

    // Crash after the branch was created and before the PR: the retry opens the PR on that branch.
    const g2 = fakeGitHub(repoFiles());
    g2.s.refs.set(`heads/post/${SLUG}`, "c9");
    const c = await createGitHubSite(g2.octokit, { owner: "o", repo: "r" }).propose([create()]);
    expect(c.branch).toBe(`post/${SLUG}`);
    expect(g2.s.prs).toHaveLength(1);
    expect(g2.s.calls.filter((x) => x.startsWith("createRef"))).toHaveLength(0);
  });

  test("a PR closed without merging is reported as rejected, never as the proposal; a merged one is returned", async () => {
    const { octokit, s } = fakeGitHub(repoFiles());
    const site = createGitHubSite(octokit, { owner: "o", repo: "r" });
    const a = await site.propose([create()]);
    s.prs[0]!.state = "closed";
    await expect(site.propose([create()])).rejects.toThrow(/rechazada: cambie el slug/);
    s.prs[0]!.merged = true;
    await expect(site.propose([create()])).resolves.toEqual(a);
  });

  test("a path that already exists on the base branch is refused, and nothing is written", async () => {
    const { octokit, s } = fakeGitHub(repoFiles());
    const site = createGitHubSite(octokit, { owner: "o", repo: "r" });
    await expect(site.propose([create({}, [{ path: "existente.jpg", contentBase64: B64("x") }])])).rejects.toThrow(/ya existe/);
    await expect(site.propose([{ ...create(), slug: "respaldos-que-si-funcionan" }])).rejects.toThrow(/ya existe/);
    expect(s.blobs.size).toBe(0);
    expect(s.prs).toHaveLength(0);
  });

  test("bad slugs, image paths and frontmatter keys are refused as StepError", async () => {
    const { octokit } = fakeGitHub(repoFiles());
    const site = createGitHubSite(octokit, { owner: "o", repo: "r" });
    await expect(site.propose([{ ...create(), slug: "../x" }])).rejects.toBeInstanceOf(StepError);
    await expect(site.propose([create({}, [{ path: "../../etc/x.jpg", contentBase64: "" }])])).rejects.toThrow(/imagen/);
    await expect(site.propose([create({}, [{ path: "src/components/x.jpg", contentBase64: "" }])])).rejects.toThrow(/imagen/);
    await expect(site.propose([create({}, [{ path: "otro.md", contentBase64: "" }])])).rejects.toThrow(/imagen/);
    await expect(site.propose([create({ caso: {} })])).rejects.toThrow(/frontmatter no válido/);
    await expect(site.propose([create(), create()])).rejects.toThrow(/exactamente un cambio/);
  });

  test("propose(update) edits content on site/<change>, keeping the file's comments", async () => {
    const { octokit, s } = fakeGitHub(repoFiles());
    const site = createGitHubSite(octokit, { owner: "o", repo: "r" });
    const cr = await site.propose([{ action: "update", ref: { type: "post", id: "respaldos-que-si-funcionan", url: "" }, frontmatter: { quote: "Nueva frase." } }]);
    expect(cr.branch).toBe("site/post-respaldos-que-si-funcionan");
    const tree = s.trees.get(s.commits.get(s.refs.get(`heads/${cr.branch}`)!)!.tree)!;
    expect(tree.entries.map((e) => e.path)).toEqual(["src/content/blog/respaldos-que-si-funcionan.md"]);
    const md = s.blobs.get(tree.entries[0]!.sha)!;
    expect(md).toContain("# Tarjeta en la página del servicio");
    expect(md).toContain("Nueva frase.");
    expect(md).toContain("## ¿Qué dos cifras hay que poder decir de memoria?");
    await expect(site.propose([{ action: "update", ref: { type: "post", id: "respaldos-que-si-funcionan", url: "" }, frontmatter: { entrada: "x" } }])).resolves.toEqual(cr); // same branch: idempotent
  });

  test("only content paths are editable", () => {
    for (const p of ["src/content/blog/a.md", "src/content/services/datos.md", "src/faq.config.ts"]) expect(isEditablePath(p), p).toBe(true);
    for (const p of ["src/content.config.ts", "src/pages/index.astro", "src/layouts/Base.astro", "src/content/../pages/x.md", "package.json", ".github/workflows/ci.yml"]) {
      expect(isEditablePath(p), p).toBe(false);
    }
  });

  test("status maps PR and check state", async () => {
    const { octokit, s } = fakeGitHub(repoFiles());
    const site = createGitHubSite(octokit, { owner: "o", repo: "r" });
    const cr = await site.propose([create()]);
    const pr = s.prs[0]!;
    expect(await site.status(cr.id)).toBe("open");
    s.checks.set(pr.head.sha, [{ conclusion: "success" }, { conclusion: null }]);
    expect(await site.status(cr.id)).toBe("open");
    s.checks.set(pr.head.sha, [{ conclusion: "success" }, { conclusion: "failure" }]);
    expect(await site.status(cr.id)).toBe("checks_failed");
    pr.state = "closed";
    expect(await site.status(cr.id)).toBe("rejected");
    pr.merged = true;
    expect(await site.status(cr.id)).toBe("merged");
  });

  test(".platform/site.json replaces the default contract", async () => {
    const siteJson = JSON.stringify({
      types: [{ name: "post", path: "content/posts", url: "/notas/{slug}/", imagesPath: "public/img", fields: { title: "required", body2: "optional" } }],
    });
    const { octokit } = fakeGitHub({ ".platform/site.json": siteJson, "content/posts/hola.md": "---\ntitle: Hola\n---\nx" });
    const site = createGitHubSite(octokit, { owner: "o", repo: "r" });
    expect((await site.describe()).types[0]).toMatchObject({ name: "post", path: "content/posts", fields: { title: "required" } });
    expect((await site.list("post"))[0]).toMatchObject({ id: "hola", url: "/notas/hola/", title: "Hola" });
    await expect(site.propose([{ ...create(), frontmatter: { title: "x", excerpt: "no está" } }])).rejects.toThrow(/frontmatter no válido/);
    await expect(site.propose([{ ...create(), frontmatter: {} }])).rejects.toThrow(/title/);
  });

  test("the per-tenant factory reads the token from the env var the tenant names, GITHUB_TOKEN_* only", async () => {
    const tenant = (site: unknown): Tenant => ({ id: "t", slug: "t", name: "T", settings: { site }, monthlyLimitUsd: null, paused: false });
    const tokens: string[] = [];
    const { octokit } = fakeGitHub(repoFiles());
    const make = (auth: string) => (tokens.push(auth), octokit);
    const env = { GITHUB_TOKEN_DS: "tok", GEMINI_API_KEY: "secret" };

    const ok = githubSiteFor(async () => tenant({ owner: "o", repo: "r", tokenEnv: "GITHUB_TOKEN_DS" }), env, make)("t");
    expect(await ok.list("post")).toHaveLength(1);
    expect(tokens).toEqual(["tok"]);

    const other = githubSiteFor(async () => tenant({ owner: "o", repo: "r", tokenEnv: "GEMINI_API_KEY" }), env, make)("t");
    await expect(other.list("post")).rejects.toThrow(/settings.site/);
    const unset = githubSiteFor(async () => tenant({ owner: "o", repo: "r", tokenEnv: "GITHUB_TOKEN_NONE" }), env, make)("t");
    await expect(unset.list("post")).rejects.toThrow(/GITHUB_TOKEN_NONE/);
    const none = githubSiteFor(async () => tenant(undefined), env, make)("t");
    await expect(none.list("post")).rejects.toBeInstanceOf(StepError);
    expect(tokens).toEqual(["tok"]);
  });
});
