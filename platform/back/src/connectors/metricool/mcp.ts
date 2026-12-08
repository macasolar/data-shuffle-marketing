import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

// Shared by the Metricool and knowledge base connectors: one MCP tool call with a bearer token.

export type Log = (msg: string, data?: unknown) => void;
export const warn: Log = (msg, data) => console.warn(`[connectors] ${msg}`, data ?? "");

/** Builds the transport for one call. Tests pass an in-memory transport instead. */
export type Connect = (bearer: string) => Transport;

export const httpTransport =
  (url: string): Connect =>
  (bearer) =>
    new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${bearer}` } } });

/**
 * Calls one tool and returns its payload: structuredContent when present, else the text content parsed as JSON,
 * else the raw text. A tool error becomes a thrown Error carrying the tool's message.
 */
// shortcut: one MCP session per call (initialize + call + close); keep a session per client if call volume grows.
export async function callTool(connect: Connect, bearer: string, name: string, args: Record<string, unknown>): Promise<unknown> {
  const client = new Client({ name: "dsm-platform", version: "0.1.0" });
  await client.connect(connect(bearer));
  try {
    const res = await client.callTool({ name, arguments: args });
    const content = Array.isArray(res.content) ? (res.content as { type: string; text?: string }[]) : [];
    const text = content
      .filter((c) => c.type === "text")
      .map((c) => c.text ?? "")
      .join("");
    if (res.isError) throw new Error(`${name} failed: ${text.slice(0, 500)}`);
    if (res.structuredContent !== undefined) return res.structuredContent;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  } finally {
    await client.close();
  }
}

/** Many APIs wrap the payload in `{ data: ... }`; returns the inside when so. */
export const unwrap = (v: unknown): unknown => (v && typeof v === "object" && !Array.isArray(v) && "data" in v ? (v as { data: unknown }).data : v);
