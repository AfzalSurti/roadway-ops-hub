import * as XLSX from "xlsx";
import type { QuotationPaymentStage, QuotationScopeSection, QuotationTerms } from "@/lib/domain";

/** One line of a quotation: [marker, text, ...] or [text]. The marker is 1, 2 for a heading or a, b for a point. */
type Row = string[];
type Part = "scope" | "skip" | keyof QuotationTerms;

const clean = (value: string) => value.replace(/\s+/g, " ").trim();

/** The headings of our quotations and what stands under each. "skip": printed by the app itself (fees). */
const HEADINGS: Array<[RegExp, Part]> = [
  [/^(detailed )?scope of (the )?(services?|works?)$/i, "scope"],
  [/^((consultancy|professional|our) )?(fees?|charges)( structure| details)?$/i, "skip"],
  [/^(gst|tax(es)?)$/i, "taxes"],
  [/^payment( terms?| schedule| stages)?( (&|and) conditions?)?$|^terms of payment$/i, "payment"],
  [/^time ?-?(frame|schedule|period|line|limit)$|^completion (period|time)$|^duration$/i, "timeFrame"],
  [/^inclusions?$/i, "inclusions"],
  [/^exclusions?$/i, "exclusions"],
  [/^notes?$/i, "notes"],
  // General conditions have no place of their own; they are printed with the validity.
  [/^((offer|quotation|price) )?validity( period)?$|^(general )?terms? ?(&|and)? ?conditions?$/i, "validity"]
];
const CLOSING = /^(in case of any query|for any query|thank(ing)? you|yours (faithfully|truly|sincerely)|\(?authori[sz]ed signatory)/i;

const TABLE_HEAD = /^(sr|sl|s)\.? ?no\b/i;
const MARKER = /^\(?([a-z]|\d{1,2}|[ivx]{2,4})[.):]*$/i;
const INLINE_MARKER = /^(?:\(?([a-z]|\d{1,2})[.)]+\s+|\(([a-z]|\d{1,2})\)(?=\S))/i;
const BULLET = /^[•●▪◦‣➢➤✓*·\uf0b7\uf0a7\uf0d8-]\s*(?=\S)/;

function splitMarker(cells: Row): { marker: string; text: string } {
  if (cells.length > 1 && MARKER.test(cells[0])) {
    // A stage table: "1 | On survey | 20%".
    const percent = cells.slice(2).find((cell) => /^\d+(\.\d+)?\s*%$/.test(cell));
    return { marker: cells[0].match(MARKER)![1], text: percent ? `${percent} ${cells[1]}` : cells[1] };
  }
  const text = cells[0];
  const inline = text.match(INLINE_MARKER);
  if (inline) return { marker: inline[1] ?? inline[2], text: text.slice(inline[0].length) };
  return BULLET.test(text) ? { marker: "a", text: text.replace(BULLET, "") } : { marker: "", text };
}

function readHeading(text: string): { part: Part; rest: string } | null {
  const [, name, rest] = text.match(/^([^:]*):?(.*)$/)!;
  const plain = name.replace(/[\s\-–.]+$/, "").trim();
  const found = HEADINGS.find(([pattern]) => pattern.test(plain));
  return found ? { part: found[1], rest: rest.replace(/^[\s\-–]+/, "").replace(/^\(i\)\s*/, "") } : null;
}

const VALUE_OF = /^of\s+(?:the\s+)?(?:total\s+)?(?:(?:contract|work order|order|quoted|project)\s+)?(?:value|amount|price|fees?|cost)\s*/i;

function readStage(line: string): QuotationPaymentStage | null {
  const percent = line.match(/^(\d+(?:\.\d+)?)\s*%\s*(.*)$/);
  if (percent) return { unit: "PERCENT", value: Number(percent[1]), description: percent[2].replace(VALUE_OF, "").trim() || "of contract value" };
  const lumpSum = line.match(/^(?:lump\s*sum\s*)?(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d+)?)\s*(?:\/-)?\s*(.*)$/i);
  if (lumpSum) return { unit: "LS", value: Number(lumpSum[1].replace(/,/g, "")), description: lumpSum[2] || "of contract value" };
  return null;
}

/** Our letter prints these by itself. */
const PRINTED = /jurisdiction|(\bdd\b|cheque|neft|rtgs).*(name of|favou?r of|payable)/i;

/** @param wraps an unmarked line goes on from the line above it (a PDF has no paragraphs) */
export function parseQuotationRows(rows: Row[], wraps = false): { scope: QuotationScopeSection[]; terms: QuotationTerms } {
  const scope: QuotationScopeSection[] = [];
  // Payment lines that are not stages go with the validity, as before.
  const lines: Required<Record<Exclude<keyof QuotationTerms, "paymentNotes">, string[]>> = {
    validity: [], payment: [], timeFrame: [], inclusions: [], exclusions: [], taxes: [], notes: [], contacts: []
  };
  let part: Part = "skip";

  const addScope = (marker: string, text: string) => {
    const last = scope[scope.length - 1];
    if (!marker && wraps && last) {
      if (last.items.length) last.items[last.items.length - 1] += ` ${text}`;
      else last.title += ` ${text}`;
    } else if (!last || /\d/.test(marker) || (!marker && text.endsWith(":"))) scope.push({ title: text, items: [] });
    else last.items.push(text);
  };

  for (const raw of rows) {
    const cells = raw.map(clean).filter(Boolean);
    if (!cells.length) continue;
    if (TABLE_HEAD.test(cells[0])) {
      // The head of a table: of the fees, or of the scope.
      if (/fees|amount|\brs\b/i.test(cells.join(" "))) part = "skip";
      continue;
    }
    const { marker, text } = splitMarker(cells);
    if (CLOSING.test(text)) {
      part = "skip";
      continue;
    }
    const heading = readHeading(text);
    if (heading) part = heading.part;
    const body = heading ? heading.rest : text;
    if (!body || part === "skip") continue;
    if (part === "scope") addScope(heading ? "" : marker, body);
    else if (!marker && !heading && wraps && lines[part].length) lines[part][lines[part].length - 1] += ` ${body}`;
    else lines[part].push(body);
  }

  const payment: QuotationPaymentStage[] = [];
  const validity = [...lines.validity];
  for (const line of lines.payment) {
    const stage = readStage(line);
    if (stage) payment.push(stage);
    // Such as interest on late payment.
    else if (!PRINTED.test(line)) validity.push(line);
  }
  // Taxes, a note or contacts only when the file has them; otherwise the standard ones are printed.
  const { taxes, notes, contacts, ...rest } = lines;
  const extras = Object.fromEntries(Object.entries({ taxes, notes, contacts }).filter(([, list]) => list.length));
  return {
    scope: scope.map((s) => ({ ...s, title: s.title.replace(/[\s:]+$/, "") })),
    terms: { ...rest, ...extras, validity: validity.filter((line) => !PRINTED.test(line)), payment }
  };
}

/** The first sheet in use that has a scope. Rows hidden in Excel are not printed, so they are left out here too. */
export function excelRows(data: Uint8Array): Row[] {
  const book = XLSX.read(data, { type: "array", cellStyles: true });
  const sheets = book.SheetNames.filter((_, i) => !book.Workbook?.Sheets?.[i]?.Hidden).map((name) => {
    const sheet = book.Sheets[name];
    const first = XLSX.utils.decode_range(sheet["!ref"] ?? "A1").s.r;
    return XLSX.utils
      .sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: "", blankrows: true })
      .filter((_, i) => !sheet["!rows"]?.[first + i]?.hidden)
      .map((cells) => cells.map(String));
  });
  return sheets.find((rows) => rows.some((cells) => cells.some((cell) => /^\W*scope of/i.test(cell)))) ?? sheets[0] ?? [];
}

const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

export function wordRows(data: Uint8Array): Row[] {
  const zip = XLSX.CFB.read(data, { type: "array" });
  const xml = (path: string) => {
    const file = XLSX.CFB.find(zip, path);
    return file && new DOMParser().parseFromString(new TextDecoder().decode(new Uint8Array(file.content as ArrayLike<number>)), "application/xml");
  };
  const doc = xml("/word/document.xml");
  if (!doc) throw new Error("This is not a Word (.docx) file");

  const all = (node: Document | Element, tag: string) => Array.from(node.getElementsByTagNameNS(WORD, tag));
  const val = (node: Element | undefined, name = "val") => node?.getAttributeNS(WORD, name) ?? "";
  const numbering = xml("/word/numbering.xml");
  /** Word keeps the 1, 2 or a, b of a list outside the text. */
  const markerOf = (p: Element) => {
    const num = all(p, "numPr")[0];
    if (!num) return "";
    const level = val(all(num, "ilvl")[0]) || "0";
    const list = numbering && all(numbering, "num").find((n) => val(n, "numId") === val(all(num, "numId")[0]));
    const abstract = list && all(numbering, "abstractNum").find((n) => val(n, "abstractNumId") === val(all(list, "abstractNumId")[0]));
    const format = abstract && all(abstract, "lvl").find((n) => val(n, "ilvl") === level);
    return level === "0" && format && val(all(format, "numFmt")[0]) === "decimal" ? "1" : "a";
  };
  const paragraph = (p: Element): Row[] => {
    const text = Array.from(p.getElementsByTagNameNS(WORD, "*"))
      .map((n) => (n.localName === "t" ? n.textContent : n.localName === "br" ? "\n" : n.localName === "tab" && n.parentElement?.localName === "r" ? "\t" : ""))
      .join("");
    if (!text.trim()) return [];
    const marker = markerOf(p);
    return text.split("\n").map((line, i) => [i === 0 ? marker : "", ...line.split("\t")]);
  };
  const block = (parent: Element): Row[] =>
    Array.from(parent.children).flatMap((node) => {
      if (node.localName === "p") return paragraph(node);
      if (node.localName === "sdt") return Array.from(node.children).filter((n) => n.localName === "sdtContent").flatMap(block);
      if (node.localName !== "tbl") return [];
      return Array.from(node.children)
        .filter((n) => n.localName === "tr")
        .flatMap((tr) => {
          const cells = Array.from(tr.children).filter((n) => n.localName === "tc");
          // One wide cell is only a frame around ordinary paragraphs.
          if (cells.length === 1) return block(cells[0]);
          return [cells.map((cell) => block(cell).map((row) => row.join(" ")).join(" "))];
        });
    });
  return block(all(doc, "body")[0]);
}

type Piece = { text: string; x: number; y: number; width: number; size: number };

/** Pieces of text on a page, top to bottom, as rows. */
function pageRows(pieces: Piece[]): Row[] {
  const lines: Array<{ y: number; size: number; pieces: Piece[] }> = [];
  for (const piece of [...pieces].sort((a, b) => b.y - a.y)) {
    const line = lines[lines.length - 1];
    if (line && line.y - piece.y < 2.5) line.pieces.push(piece);
    else lines.push({ y: piece.y, size: piece.size, pieces: [piece] });
  }
  const read = lines
    .map(({ y, size, pieces: parts }) => {
      let end = 0;
      let text = "";
      parts.sort((a, b) => a.x - b.x).forEach((p, i) => {
        // A wide space after the marker is a new column.
        const gap = p.x - end;
        text += (i === 0 ? "" : gap > p.size * 0.6 ? "\t" : gap > p.size * 0.12 ? " " : "") + p.text;
        end = p.x + p.width;
      });
      const cells = text.split("\t").map(clean).filter(Boolean);
      const marked = MARKER.test(cells[0] ?? "");
      const rest = clean((marked ? cells.slice(1) : cells).join(" "));
      return { y, size, marker: marked ? cells[0] : "", text: rest };
    })
    .filter((line) => (line.marker || line.text) && !/^(page ?)?\d+ ?of ?\d+$/i.test(line.text));

  // In an Excel table the marker stands at the middle of its text, so it can be between two lines of it.
  if (!read.some((line) => line.marker && !line.text)) return read.map((line) => (line.marker ? [line.marker, line.text] : [line.text]));
  const rows: Row[] = [];
  let above: typeof read = [];
  let bottom = Infinity;
  const flush = () => {
    above.forEach((line) => rows.push([line.text]));
    above = [];
  };
  for (const line of read) {
    if (line.marker) {
      const top = above[0]?.y ?? line.y;
      rows.push([line.marker, clean([...above.map((l) => l.text), line.text].join(" "))]);
      above = [];
      // As much text below the marker as above it.
      bottom = 2 * line.y - top - line.size / 2;
    } else if (line.y >= bottom) rows[rows.length - 1][1] += ` ${line.text}`;
    else {
      bottom = Infinity;
      if (readHeading(line.text.replace(INLINE_MARKER, "")) || CLOSING.test(line.text) || TABLE_HEAD.test(line.text)) {
        flush();
        rows.push([line.text]);
      } else above.push(line);
    }
  }
  flush();
  return rows.filter((row) => row.some(Boolean));
}

export async function pdfRows(data: Uint8Array): Promise<Row[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // Runs without a separate worker file: these are small files, and some web servers send .mjs files the wrong way.
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker ??= await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const task = pdfjs.getDocument({ data });
  const pdf = await task.promise;
  const rows: Row[] = [];
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const { items } = await (await pdf.getPage(n)).getTextContent();
    const pieces = items.flatMap((item) =>
      "str" in item && item.str.trim() ? [{ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, size: item.height || 10 }] : []
    );
    rows.push(...pageRows(pieces));
  }
  await task.destroy();
  if (!rows.length) throw new Error("This PDF is a scan (a picture), so its text cannot be read. Upload the Word or Excel file, or type the format below.");
  return rows;
}

/** Reads the scope and terms of a standard quotation in PDF, Word or Excel. */
export async function readQuotationFormat(file: File) {
  const data = new Uint8Array(await file.arrayBuffer());
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "pdf") return parseQuotationRows(await pdfRows(data), true);
  if (extension === "docx") return parseQuotationRows(wordRows(data));
  if (extension === "xlsx" || extension === "xls") return parseQuotationRows(excelRows(data));
  throw new Error("Upload a PDF, Word (.docx) or Excel file. Save an old .doc file as .docx first.");
}
