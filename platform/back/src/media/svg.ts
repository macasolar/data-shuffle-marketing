// A strict SVG check for uploads. There is no sanitiser in the dependencies, so an SVG that could run code or
// load something from outside is REJECTED, never cleaned. Logos and icons do not need any of it.

const entity = (s: string) => s.replace(/&#x([0-9a-f]+);?/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16) || 32)).replace(/&#(\d+);?/g, (_m, d: string) => String.fromCodePoint(Number(d) || 32));
const SAFE_REF = /^(#|data:image\/(png|jpeg|gif|webp);base64,)/i;

/** The reason an SVG is not accepted, or null when it is plain vector drawing. Not an SVG at all gives "not_svg". */
export function svgProblem(body: Buffer): string | null {
  // shortcut: UTF-8 only (UTF-16 SVGs are refused as not_svg), enough for every editor's export.
  const raw = body.toString("utf8");
  if (!/<svg[\s>/]/i.test(raw)) return "not_svg";
  if (/<!ENTITY|<!DOCTYPE[^>]*\[|<\?xml-stylesheet/i.test(raw)) return "it declares entities or a stylesheet";
  const s = entity(raw).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\\/g, "");
  if (/<\s*(script|foreignObject|iframe|embed|object|audio|video|animate|set|handler|listener)\b/i.test(s)) return "it contains script, foreignObject, animation or embedded content";
  if (/[\s"'/]on[a-z]+\s*=/i.test(s)) return "it contains event handler attributes";
  if (/(java|vb)script\s*:|data\s*:\s*text\/html|@import|expression\s*\(/i.test(s)) return "it contains a script URL or an import";
  for (const m of s.matchAll(/\b(?:xlink:)?(?:href|src)\s*=\s*(["'])(.*?)\1/gi)) if (!SAFE_REF.test(m[2]!.trim())) return "it references something outside the file";
  for (const m of s.matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/gi)) if (!SAFE_REF.test(m[2]!.trim())) return "it references something outside the file";
  return null;
}
