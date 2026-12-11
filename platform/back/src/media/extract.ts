// Text out of an uploaded document, without AI, so a later AI step can read what the business uploaded.
// Plain text as is; PDF through unpdf (pdf.js); Word, PowerPoint and OpenDocument are zip files of XML,
// read here with node:zlib. Scanned PDFs have no text layer and give "". Unknown types give null.
import { inflateRawSync } from "node:zlib";
import { extractText as pdfText, getDocumentProxy } from "unpdf";

export const MAX_TEXT = 100_000;

export const TEXT_MIME = /^text\/(plain|markdown|csv)$/;
const ZIP_DOCS: Record<string, RegExp> = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": /^word\/(document|footnotes)\.xml$/,
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": /^ppt\/slides\/slide\d+\.xml$/,
  "application/vnd.oasis.opendocument.text": /^content\.xml$/,
  "application/vnd.oasis.opendocument.presentation": /^content\.xml$/,
};
export const DOC_MIME = Object.keys(ZIP_DOCS);
/** The types we can read text from, for the upload whitelist. */
export const readable = (mime: string) => TEXT_MIME.test(mime) || mime === "application/pdf" || mime in ZIP_DOCS;

const MAX_ENTRY = 20_000_000; // an entry that inflates past this is not read (zip bomb)

/** The entries of a zip whose names match, inflated. Reads the central directory; stored and deflated entries only. */
export function zipEntries(zip: Buffer, want: RegExp): { name: string; data: Buffer }[] {
  // The end-of-central-directory record is in the last 64 KiB + 22 bytes.
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a zip file");
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  const out: { name: string; data: Buffer }[] = [];
  for (let n = 0; n < count && p + 46 <= zip.length; n++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error("bad zip directory");
    const method = zip.readUInt16LE(p + 10);
    const size = zip.readUInt32LE(p + 20);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const name = zip.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (!want.test(name) || zip.readUInt32LE(local) !== 0x04034b50) continue;
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const raw = zip.subarray(start, start + size);
    if (method === 0) out.push({ name, data: raw });
    else if (method === 8) out.push({ name, data: inflateRawSync(raw, { maxOutputLength: MAX_ENTRY }) });
  }
  return out;
}

/** Visible text of Office/OpenDocument XML: a line per paragraph, tags dropped, entities decoded. */
export function xmlText(xml: string): string {
  return xml
    .replace(/<\/(w:p|a:p|text:p|text:h)>|<(w:br|w:tab|text:line-break)\b[^>]*\/>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

const withTimeout = <T>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms).unref())]);

/** The document's text, capped at MAX_TEXT; null when the type is not readable. Throws on a broken file. */
export async function extractText(mime: string, bytes: Buffer): Promise<string | null> {
  let text: string;
  if (TEXT_MIME.test(mime)) text = bytes.toString("utf8");
  else if (mime === "application/pdf") {
    const pdf = await withTimeout(getDocumentProxy(new Uint8Array(bytes)), 20_000);
    text = (await withTimeout(pdfText(pdf, { mergePages: true }), 30_000)).text;
  } else if (ZIP_DOCS[mime]) {
    const entries = zipEntries(bytes, ZIP_DOCS[mime]);
    // Slides in their number order, not the zip's.
    entries.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    text = entries.map((e) => xmlText(e.data.toString("utf8"))).join("\n\n");
  } else return null;
  return text.replaceAll("\u0000", "").trim().slice(0, MAX_TEXT); // Postgres text refuses NUL
}
