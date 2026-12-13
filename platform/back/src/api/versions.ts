// Versions through the public API and MCP: the key (or the OAuth connection) reaches the company, then history.ts does the work.
import { z } from "zod";
import { createManualVersion, diffVersions, listChanges, listVersions, restoreVersion } from "./history.js";
import { companyOfKey, type KeyCtx } from "./service.js";
import { actorOf, assertWrite } from "./write.js";
import { ownerRequired } from "../errors.js";

export const VersionBody = z.strictObject({ name: z.string().trim().min(1).max(120) });
export const RestoreBody = z.strictObject({ section: z.string().min(1).max(80).optional().describe("Only this section: a guide section (id or name), brand, profile or context") });

export async function versionsOf(k: KeyCtx, companyId: string) {
  await companyOfKey(k, companyId);
  return listVersions(companyId);
}

export async function saveVersion(k: KeyCtx, companyId: string, body: z.infer<typeof VersionBody>) {
  assertWrite(k);
  await companyOfKey(k, companyId);
  return createManualVersion(companyId, body.name, k.userId);
}

export async function compare(k: KeyCtx, companyId: string, versionId: string, to?: string) {
  await companyOfKey(k, companyId);
  return diffVersions(companyId, versionId, to, "en");
}

/** Restoring needs the write scope and the key's person (or the OAuth person) to be an owner of the company right now. */
export async function restore(k: KeyCtx, companyId: string, versionId: string, body: z.infer<typeof RestoreBody>) {
  assertWrite(k);
  if ((await companyOfKey(k, companyId)).role !== "owner") throw ownerRequired();
  return restoreVersion(companyId, versionId, { actor: await actorOf(k), userId: k.userId, section: body.section });
}

export async function changesSince(k: KeyCtx, companyId: string, since: string, limit = 100) {
  await companyOfKey(k, companyId);
  return listChanges(companyId, { since: new Date(since), limit });
}
