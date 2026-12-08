import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { checkWorkflows, lockWorkflows, readLock, releasedVersions } from "../src/workflows/lock.js";
import { listVersions, loadTranslation, loadVersion, STEP_KINDS } from "../src/workflows/loader.js";
import { inputSchema } from "../src/workflows/schemas.js";
import { SOCIAL_PROMPTS, SOCIAL_YAML, tempRoot, writeWorkflow } from "./fakes.js";

const REPO_WORKFLOWS = fileURLToPath(new URL("../../workflows/", import.meta.url));

describe("workflow loader", () => {
  test("loads a valid version with its prompts and hash", () => {
    const root = tempRoot();
    writeWorkflow(root, "social", 1, SOCIAL_YAML, { ...SOCIAL_PROMPTS, "NOTES.md": "notas" });
    const v = loadVersion(root, "social", 1);
    expect(v.def.steps.map((s) => s.kind)).toContain("metricool-schedule");
    expect(Object.keys(v.prompts).sort()).toEqual(["prompts/escribir.md", "prompts/sistema.md"]);
    expect(v.notes).toBe("notas");
    expect(v.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(listVersions(root)).toEqual([{ id: "social", versions: [1] }]);
  });

  test("rejects unknown kinds, missing prompts, bad targets, unknown schemas and models", () => {
    const bad = (yaml: string, prompts: Record<string, string> = SOCIAL_PROMPTS) => {
      const root = tempRoot();
      writeWorkflow(root, "w", 1, yaml, prompts);
      return () => loadVersion(root, "w", 1);
    };
    const base = SOCIAL_YAML.replace("id: social", "id: w");
    expect(bad(base.replace("kind: approval", "kind: publish-now"))).toThrow();
    expect(bad(base, { "prompts/sistema.md": "x" })).toThrow(/escribir.md does not exist/);
    expect(bad(base.replace("{ id: approve, kind: approval, target: write }", "{ id: approve, kind: approval, target: later }"))).toThrow(/not an earlier step/);
    expect(bad(base.replace("output: SocialPostsOutput", "output: Whatever"))).toThrow();
    expect(bad(base.replace("model: default-writer", "model: gpt-x"))).toThrow(/model alias/);
    expect(bad(base.replace("version: 1", "version: 2"))).toThrow(/folder is v1/);
  });

  test("every v1 workflow in the repo loads", () => {
    const found = listVersions(REPO_WORKFLOWS).filter((w) => w.versions.includes(1));
    expect(found.map((w) => w.id)).toEqual(expect.arrayContaining(["blog-article", "from-article", "presence-audit", "social-post", "weekly-batch"]));
    for (const w of found) expect(() => loadVersion(REPO_WORKFLOWS, w.id, 1)).not.toThrow();
  });

  test("the step kinds are the closed set of the spec", () => {
    expect([...STEP_KINDS].sort()).toEqual(
      ["approval", "audit-fetch", "check", "image-generate", "kb-propose", "kb-retrieve", "llm", "llm-review", "metricool-schedule", "metrics-fetch", "render", "site-list", "site-propose", "url-fetch"].sort(),
    );
  });
});

describe("lock", () => {
  test("locking records hashes; a released version that changes fails the check", () => {
    const root = tempRoot();
    writeWorkflow(root, "social", 1, SOCIAL_YAML, SOCIAL_PROMPTS);
    expect(checkWorkflows(root)).toEqual([]);
    expect(lockWorkflows(root)).toEqual(["social/v1"]);
    expect(releasedVersions(readLock(root), "social")).toEqual([1]);
    expect(lockWorkflows(root)).toEqual([]);

    const p = join(root, "social/v1/prompts/escribir.md");
    writeFileSync(p, readFileSync(p, "utf8") + "\ncambio");
    expect(checkWorkflows(root)[0]).toMatch(/released and its files changed/);
    expect(() => lockWorkflows(root)).toThrow();
  });

  test("an invalid yaml or a locked version whose folder is gone fails", () => {
    const root = tempRoot();
    writeWorkflow(root, "social", 1, "id: [", {});
    expect(checkWorkflows(root)[0]).toMatch(/does not parse/);
    const root2 = tempRoot();
    writeFileSync(join(root2, "LOCK.json"), JSON.stringify({ "gone/v1": "a".repeat(64) }));
    expect(checkWorkflows(root2)[0]).toMatch(/folder is gone/);
  });

  test("lock only the versions asked for", () => {
    const root = tempRoot();
    writeWorkflow(root, "social", 1, SOCIAL_YAML, SOCIAL_PROMPTS);
    writeWorkflow(root, "social", 2, SOCIAL_YAML.replace("version: 1", "version: 2"), SOCIAL_PROMPTS);
    expect(lockWorkflows(root, ["social/v1"])).toEqual(["social/v1"]);
    expect(() => lockWorkflows(root, ["social/v9"])).toThrow(/not found/);
  });
});

describe("en.yaml", () => {
  test("is loaded when present, sits outside the version hash, and an invalid one fails the check", () => {
    const root = tempRoot();
    writeWorkflow(root, "social", 1, SOCIAL_YAML, SOCIAL_PROMPTS);
    expect(loadTranslation(root, "social")).toBeNull();
    lockWorkflows(root);
    const hash = loadVersion(root, "social", 1).hash;
    writeFileSync(join(root, "social/en.yaml"), "title: Social posts\nfields:\n  redes: { label: Networks, options: { gbp: Google profile } }\n");
    expect(loadTranslation(root, "social")).toEqual({ title: "Social posts", fields: { redes: { label: "Networks", options: { gbp: "Google profile" } } } });
    expect(loadVersion(root, "social", 1).hash).toBe(hash);
    expect(checkWorkflows(root)).toEqual([]);
    writeFileSync(join(root, "social/en.yaml"), "titel: x\n");
    expect(checkWorkflows(root)[0]).toMatch(/social\/en.yaml/);
  });

  test("every workflow in the repo has a valid en.yaml", () => {
    for (const { id } of listVersions(REPO_WORKFLOWS)) expect(loadTranslation(REPO_WORKFLOWS, id)?.title).toBeTruthy();
  });
});

describe("input schema", () => {
  test("builds a strict validator from the fields", () => {
    const s = inputSchema([
      { name: "tema", label: "Tema", type: "text", required: true },
      { name: "redes", label: "Redes", type: "multiselect", options: ["linkedin", { value: "gbp", label: "Google" }], required: true },
      { name: "tono", label: "Tono", type: "select", options: ["a", "b"] },
    ]);
    expect(s.safeParse({ tema: "x", redes: ["gbp"] }).success).toBe(true);
    expect(s.safeParse({ tema: " ", redes: ["gbp"] }).success).toBe(false);
    expect(s.safeParse({ tema: "x", redes: [] }).success).toBe(false);
    expect(s.safeParse({ tema: "x", redes: ["tiktok"] }).success).toBe(false);
    expect(s.safeParse({ tema: "x", redes: ["gbp"], tono: "c" }).success).toBe(false);
    expect(s.safeParse({ tema: "x", redes: ["gbp"], otro: 1 }).success).toBe(false);
  });
});
