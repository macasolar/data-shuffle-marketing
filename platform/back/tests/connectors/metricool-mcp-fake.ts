// A fake MCP server over the SDK's in-memory transport: real protocol, no network. Shared by the connector tests.
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Connect } from "../../src/connectors/metricool/mcp.js";

export type Call = { tool: string; args: Record<string, unknown>; bearer: string };
type Reply = unknown | ((args: Record<string, unknown>) => unknown);

/** Each tool answers with its reply as JSON text; an Error reply becomes an isError result. */
export function fakeMcp(replies: Record<string, Reply>) {
  const calls: Call[] = [];
  const connect: Connect = (bearer) => {
    const server = new McpServer({ name: "fake", version: "0" });
    for (const [tool, reply] of Object.entries(replies)) {
      server.registerTool(tool, { inputSchema: z.looseObject({}) }, async (args) => {
        calls.push({ tool, args: args as Record<string, unknown>, bearer });
        const out = typeof reply === "function" ? (reply as (a: Record<string, unknown>) => unknown)(args as Record<string, unknown>) : reply;
        if (out instanceof Error) return { isError: true, content: [{ type: "text" as const, text: out.message }] };
        return { content: [{ type: "text" as const, text: JSON.stringify(out) }] };
      });
    }
    const [client, srv] = InMemoryTransport.createLinkedPair();
    void server.connect(srv);
    return client;
  };
  return { connect, calls };
}
