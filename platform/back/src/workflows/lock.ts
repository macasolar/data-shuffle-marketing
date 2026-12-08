// workflows/LOCK.json: sha256 of every released version. A released version is immutable.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { hashVersionDir, listVersions, loadTranslation, loadVersion, WorkflowError } from "./loader.js";

const Lock = z.record(z.string().regex(/^[a-z][a-z0-9-]*\/v[1-9][0-9]*$/), z.string().regex(/^[0-9a-f]{64}$/));
export type Lock = z.infer<typeof Lock>;

export const lockKey = (id: string, version: number) => `${id}/v${version}`;

export function readLock(root: string): Lock {
  const file = join(root, "LOCK.json");
  if (!existsSync(file)) return {};
  return Lock.parse(JSON.parse(readFileSync(file, "utf8")));
}

export function writeLock(root: string, lock: Lock) {
  const sorted = Object.fromEntries(Object.entries(lock).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(join(root, "LOCK.json"), JSON.stringify(sorted, null, 2) + "\n");
}

/** Released versions of a workflow, highest last. */
export function releasedVersions(lock: Lock, id: string): number[] {
  return Object.keys(lock)
    .filter((k) => k.startsWith(`${id}/v`))
    .map((k) => Number(k.slice(id.length + 2)))
    .sort((a, b) => a - b);
}

/** Every problem with the workflows folder: invalid yaml, missing prompts, released versions that changed. */
export function checkWorkflows(root: string): string[] {
  const problems: string[] = [];
  let lock: Lock;
  try {
    lock = readLock(root);
  } catch (e) {
    return [`LOCK.json is invalid: ${(e as Error).message}`];
  }
  const onDisk = new Set<string>();
  for (const { id, versions } of listVersions(root)) {
    try {
      loadTranslation(root, id);
    } catch (e) {
      problems.push((e as Error).message);
    }
    for (const v of versions) {
      onDisk.add(lockKey(id, v));
      try {
        const loaded = loadVersion(root, id, v);
        const locked = lock[lockKey(id, v)];
        if (locked && locked !== loaded.hash) {
          problems.push(`${id}/v${v} is released and its files changed. Add v${v + 1} instead of editing it.`);
        }
      } catch (e) {
        problems.push(e instanceof WorkflowError ? e.message : `${id}/v${v}: ${(e as Error).message}`);
      }
    }
  }
  for (const key of Object.keys(lock)) {
    if (!onDisk.has(key)) problems.push(`${key} is in LOCK.json but its folder is gone`);
  }
  return problems;
}

/** Locks the given versions (or every unlocked one). Refuses when the folder is invalid or a locked version changed. */
export function lockWorkflows(root: string, only: string[] = []): string[] {
  const problems = checkWorkflows(root);
  if (problems.length) throw new WorkflowError(problems.join("\n"));
  const lock = readLock(root);
  const added: string[] = [];
  for (const { id, versions } of listVersions(root)) {
    for (const v of versions) {
      const key = lockKey(id, v);
      if (lock[key] || (only.length && !only.includes(key))) continue;
      lock[key] = hashVersionDir(join(root, id, `v${v}`));
      added.push(key);
    }
  }
  const unknown = only.filter((k) => !lock[k]);
  if (unknown.length) throw new WorkflowError(`not found: ${unknown.join(", ")}`);
  if (added.length) writeLock(root, lock);
  return added;
}
