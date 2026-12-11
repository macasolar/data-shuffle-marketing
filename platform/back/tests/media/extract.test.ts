import { crc32, deflateRawSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { extractText, MAX_TEXT, xmlText, zipEntries } from "../../src/media/extract.js";

/** A minimal zip (deflated entries), like the ones Word and PowerPoint write. */
function zip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = Buffer.from(content);
    const data = deflateRawSync(raw);
    const n = Buffer.from(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(8, 8);
    head.writeUInt32LE(crc32(raw), 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt32LE(raw.length, 22);
    head.writeUInt16LE(n.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(8, 10);
    dir.writeUInt32LE(crc32(raw), 16);
    dir.writeUInt32LE(data.length, 20);
    dir.writeUInt32LE(raw.length, 24);
    dir.writeUInt16LE(n.length, 28);
    dir.writeUInt32LE(offset, 42);
    locals.push(head, n, data);
    central.push(dir, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

/** A one-page PDF saying `text`, with a correct xref table. */
function pdf(text: string): Buffer {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const at: number[] = [];
  objs.forEach((o, i) => {
    at.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

describe("document text", () => {
  test("Word: a line per paragraph, entities decoded, other parts of the zip ignored", async () => {
    const doc = zip({
      "[Content_Types].xml": "<Types/>",
      "word/document.xml": '<w:document><w:body><w:p><w:r><w:t>Panadería &amp; Café</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Abrimos a las 6</w:t></w:r></w:p></w:body></w:document>',
      "word/styles.xml": "<w:styles><w:t>no</w:t></w:styles>",
    });
    expect(await extractText(DOCX, doc)).toBe("Panadería & Café\nAbrimos a las 6");
  });

  test("PowerPoint: slides in their number order", async () => {
    const deck = zip({ "ppt/slides/slide10.xml": "<a:p><a:t>Diez</a:t></a:p>", "ppt/slides/slide2.xml": "<a:p><a:t>Dos</a:t></a:p>" });
    expect(await extractText(PPTX, deck)).toBe("Dos\n\nDiez");
  });

  test("PDF text layer through pdf.js", async () => {
    expect(await extractText("application/pdf", pdf("Hola desde el PDF"))).toBe("Hola desde el PDF");
  });

  test("plain text is capped; images and unknown types give null; a broken document throws", async () => {
    expect(await extractText("text/plain", Buffer.from("x".repeat(MAX_TEXT + 10)))).toHaveLength(MAX_TEXT);
    expect(await extractText("image/png", Buffer.from("png"))).toBeNull();
    await expect(extractText(DOCX, Buffer.from("not a zip"))).rejects.toThrow(/zip/);
    expect(zipEntries(zip({ "a.xml": "1" }), /^b/)).toEqual([]);
    expect(xmlText("<text:p>Uno</text:p><text:p>Dos</text:p>")).toBe("Uno\nDos");
  });
});
