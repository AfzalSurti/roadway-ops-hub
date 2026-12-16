import * as XLSX from "xlsx";
import type { BillingContractPayload, BillingHead } from "@/lib/domain";

/** "before": already billed = up to the bill before this file's. "included": this file's bill was sent too. */
export type AlreadyBilled = "included" | "before";
type Cell = string | number | boolean | null | undefined;
type Item = BillingContractPayload["items"][number];

// How each head is titled on the client's bills: "III. Transportation ( Fixed Rate on rental basis)".
const NUMBERED_TITLES: Array<[RegExp, BillingHead]> = [
  [/^support/i, "SUPPORT_STAFF"],
  [/^transport/i, "TRANSPORT"],
  [/^duty travel/i, "DUTY_TRAVEL"],
  [/^office rent/i, "OFFICE_RENT"],
  [/^office suppl/i, "OFFICE_SUPPLIES"],
  [/^office furniture/i, "FURNITURE"],
  [/^report/i, "REPORTS"],
  [/^(road )?survey/i, "SURVEY"],
  [/^contingenc/i, "CONTINGENCIES"]
];

const textOf = (cell: Cell) => (cell == null ? "" : String(cell).replace(/\s+/g, " ").trim());
const numberOf = (cell: Cell) => (typeof cell === "number" ? cell : Number(textOf(cell).replace(/,/g, "")) || 0);
const round3 = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Reads the staff and items of a head-wise bill. Every head is laid out differently, but each has a Rate
 * and then an Amount for: contract, up to previous invoice, this invoice, cumulative. So only those columns
 * are looked up (by heading), and each quantity is its amount / rate.
 */
function readItems(sheets: Cell[][][], alreadyBilled: AlreadyBilled): Item[] {
  // If a head is on two sheets (an old copy left in the file), the later sheet is used, never both.
  const byHead = new Map<BillingHead, Item[]>();
  for (const rows of sheets) {
    let head: BillingHead | null = null;
    let items: Item[] = [];
    let headings: string[] = [];
    let headingsDone = false;
    for (const row of rows) {
      const first = textOf(row[0]);
      const description = textOf(row[1]);

      if (/^\d+$/.test(first)) {
        if (!head || !description) continue;
        const amounts = headings.flatMap((h, i) => (/^amount/i.test(h) ? [i] : []));
        const contractAmount = numberOf(row[amounts[0]]);
        // A lump sum (contingencies) has no rate: it is one unit of the whole amount.
        const rateColumn = headings.findIndex((h) => /^\*?rate/i.test(h));
        const rate = rateColumn < 0 ? contractAmount : numberOf(row[rateColumn]);
        const qty = (amount: number) => (rate ? round3(amount / rate) : 0);
        const nameColumn = headings.findIndex((h) => /^(name|vehicle no)/i.test(h));
        const name = nameColumn < 0 ? "" : textOf(row[nameColumn]);
        items.push({
          head,
          description: description.slice(0, 300),
          name: name === "-" ? "" : name.slice(0, 200),
          rate,
          contractQty: qty(contractAmount),
          openingQty: qty(numberOf(row[amounts[alreadyBilled === "included" ? 3 : 1]]))
        });
        byHead.set(head, items);
        headingsDone = true;
        continue;
      }

      const title = `${first} ${description}`.trim();
      const numbered = title.match(/^[IVX]+\s*\.?\s+(.*)$/);
      if (numbered) {
        head = NUMBERED_TITLES.find(([pattern]) => pattern.test(numbered[1]))?.[1] ?? null;
        items = [];
        headings = [];
        headingsDone = false;
      } else if (/^(key|sub).?prof/i.test(first)) {
        // Both are under "I. Remuneration" and share its column headings.
        head = /^key/i.test(first) ? "KEY_STAFF" : "SUB_STAFF";
        items = [];
      }
      // Headings span two or three rows; the lowest one names the column. Below the items come the totals.
      if (headingsDone) continue;
      row.forEach((cell, i) => {
        const heading = textOf(cell);
        if (heading) headings[i] = heading;
      });
      headings = Array.from(headings, (h) => h ?? "");
    }
  }
  return [...byHead.values()].flat();
}

/** Reads "ITF Charges (0.414%)" and "Amount upto Previous RA Bill" of a percentage bill. */
function readPercentage(sheets: Cell[][][], alreadyBilled: AlreadyBilled) {
  let found: { percentage: number; openingAmount: number } | null = null;
  for (const rows of sheets) {
    const label = (row: Cell[]) => row.map(textOf).find((t) => /[a-z]{3}/i.test(t)) ?? "";
    const amountIn = (row?: Cell[]) => {
      const after = row ? row.findIndex((cell) => textOf(cell) === label(row)) + 1 : 0;
      return numberOf(row?.slice(after).find((cell) => typeof cell === "number"));
    };
    const charges = rows.find((row) => /charges.*?[\d.]+\s*%/i.test(label(row)));
    if (!charges) continue;
    const previous = rows.find((row) => /previous RA bill/i.test(label(row)));
    const billed = amountIn(alreadyBilled === "included" ? charges : previous);
    // The proforma and its tax invoice can be in one file; the later sheet is the final one.
    found = {
      percentage: Number(label(charges).match(/([\d.]+)\s*%/)?.[1]) || 0,
      openingAmount: Math.round(billed * 100) / 100
    };
  }
  return found;
}

/** Turns an RA bill Excel file (head-wise or percentage) into a Bill Setup for the user to check and save. */
export function parseBillSetup(data: ArrayBuffer, alreadyBilled: AlreadyBilled): BillingContractPayload {
  const workbook = XLSX.read(data);
  const sheets = workbook.SheetNames.map((name) => {
    const sheet = workbook.Sheets[name];
    // From A1, so that the first column is always column A.
    const range = { s: { r: 0, c: 0 }, e: XLSX.utils.decode_range(sheet["!ref"] ?? "A1").e };
    return XLSX.utils.sheet_to_json<Cell[]>(sheet, { header: 1, range, blankrows: false });
  }).map((rows) => rows.map((row) => Array.from(row)));

  const everyText = sheets.flat(2).map(textOf);
  const gstMode = everyText.some((t) => /\bIGST\b/i.test(t)) ? "IGST" : "CGST_SGST";
  const tdsPercent = Number(everyText.map((t) => t.match(/TDS\s*@\s*([\d.]+)\s*%/i)?.[1]).find(Boolean)) || 0;

  const items = readItems(sheets, alreadyBilled);
  if (items.length) return { type: "HEAD_WISE", gstMode, tdsPercent, percentage: 0, openingAmount: 0, items };

  const percentage = readPercentage(sheets, alreadyBilled);
  if (percentage) return { type: "PERCENTAGE", gstMode, tdsPercent, ...percentage, items: [] };

  throw new Error("No staff, items or % charges found in this file. Is it an RA bill like RA-01 or RA-02?");
}
