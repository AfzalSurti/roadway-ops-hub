import XLSX from "xlsx-js-style";
import type { BillingContract, BillingHead, FinancialProjectSummary, ProjectBillingEntry } from "@/lib/domain";
import {
  billGstNumber,
  billTotals,
  billToText,
  buildBillSummary,
  buildPercentageSummary,
  escalationRows,
  gstLines,
  summaryRows,
  type BillFigures,
  type BillSummaryHead
} from "@/lib/detailed-bill";

export type BillExcelParams = {
  entry: ProjectBillingEntry;
  contract: BillingContract;
  previous: ProjectBillingEntry[];
  project?: FinancialProjectSummary;
};

const col = XLSX.utils.encode_col;
// Lakh / crore commas, with paise only where there are any.
const RUPEES = "[>=10000000]##\\,##\\,##\\,##0;[>=100000]##\\,##\\,##0;#,##0";
const PAISE = "[>=10000000]##\\,##\\,##\\,##0.00;[>=100000]##\\,##\\,##0.00;#,##0.00";
const QTY = "0.00#";
const LINE = { style: "thin", color: { rgb: "808080" } };
const moneyFormat = (value: number) => (Number.isInteger(value) ? RUPEES : PAISE);

type Style = {
  bold?: boolean;
  italic?: boolean;
  align?: "left" | "center" | "right";
  fill?: string;
  box?: boolean;
  format?: string;
  size?: number;
};
const HEADING: Style = { bold: true, align: "center", fill: "E7ECF3" };
const TOTAL: Style = { bold: true, align: "right", fill: "F3F5F9" };

/** A sheet written cell by cell; rows and columns count from 0. */
class BillSheet {
  row = 0;
  private cells: XLSX.WorkSheet = {};
  private merges: XLSX.Range[] = [];
  private heights: XLSX.RowInfo[] = [];
  constructor(private widths: number[]) {}

  /** `formula` keeps the file live in Excel; `value` is what the software worked out, shown before Excel recalculates. */
  put(c: number, value: string | number, style: Style = {}, formula?: string) {
    const { bold, italic, align, fill, box = true, format = RUPEES, size = 10 } = style;
    const isNumber = typeof value === "number";
    this.cells[`${col(c)}${this.row + 1}`] = {
      v: value,
      t: isNumber ? "n" : "s",
      ...(formula ? { f: formula } : {}),
      ...(isNumber ? { z: format } : {}),
      s: {
        font: { name: "Times New Roman", sz: size, bold, italic },
        alignment: { vertical: "center", horizontal: align ?? (isNumber ? "right" : "left"), wrapText: true },
        ...(box ? { border: { top: LINE, bottom: LINE, left: LINE, right: LINE } } : {}),
        ...(fill ? { fill: { patternType: "solid", fgColor: { rgb: fill } } } : {}),
        ...(isNumber ? { numFmt: format } : {})
      }
    };
  }

  /** One value across columns `from`–`to`, tall enough for its text. */
  band(from: number, to: number, value: string, style: Style = {}) {
    for (let c = from; c <= to; c++) this.put(c, c === from ? value : "", style);
    if (to > from) this.merges.push({ s: { r: this.row, c: from }, e: { r: this.row, c: to } });
    const room = this.widths.slice(from, to + 1).reduce((s, w) => s + w, 0);
    this.height(Math.ceil((value.length * 1.1) / room));
  }

  /** Tall enough for `text` in column `c`. */
  fit(c: number, text: string) {
    this.height(Math.ceil((text.length * 1.1) / this.widths[c]));
  }

  height(lines: number) {
    this.heights[this.row] = { hpt: Math.max(this.heights[this.row]?.hpt ?? 16, lines * 13 + 3) };
  }

  finish() {
    this.cells["!ref"] = `A1:${col(this.widths.length - 1)}${Math.max(this.row, 1)}`;
    this.cells["!merges"] = this.merges;
    this.cells["!rows"] = this.heights;
    this.cells["!cols"] = this.widths.map((wch) => ({ wch }));
    return this.cells;
  }
}

const FIGURES: Array<[keyof BillFigures, string]> = [
  ["contract", "Contract Amount"],
  ["previous", "Cumulative upto Previous Invoice"],
  ["current", "Current Invoice"],
  ["cumulative", "Cumulative up to Current Invoice"],
  ["balance", "Balance up to Current Invoice"]
];
const FIRST_QTY = 4;
const LAST = FIRST_QTY + FIGURES.length * 2 - 1;
const ITEM_WIDTHS = [6, 42, 26, 11, ...FIGURES.flatMap(() => [10, 14])];

/** The client's file has the heads on these sheets. */
const SHEETS: Array<[string, BillingHead[]]> = [
  ["Key & Sub-Prof Staff", ["KEY_STAFF", "SUB_STAFF"]],
  ["Support, Transport, Office", ["SUPPORT_STAFF", "TRANSPORT", "DUTY_TRAVEL", "OFFICE_RENT", "OFFICE_SUPPLIES"]],
  ["Furniture, Reports, Survey", ["FURNITURE", "REPORTS", "SURVEY", "CONTINGENCIES"]]
];

type SummaryItems = BillSummaryHead["groups"][number]["items"];

/** Writes one head: headings, every person or item, a sub total per group and the head's total. Returns their Excel rows. */
function writeHead(sheet: BillSheet, head: BillSummaryHead) {
  const unit = head.groups[0].unit;
  sheet.band(0, LAST, `${head.no}. ${head.title}`, { ...HEADING, align: "left", size: 11 });
  sheet.row++;
  for (let c = 0; c < FIRST_QTY; c++) sheet.put(c, "", HEADING);
  FIGURES.forEach(([, label], i) => sheet.band(FIRST_QTY + i * 2, FIRST_QTY + i * 2 + 1, label, HEADING));
  sheet.row++;
  ["Sl. No.", "Description", "Name / Vehicle No.", "Rate", ...FIGURES.flatMap(() => [unit, "Amount"])].forEach((text, c) =>
    sheet.put(c, text, HEADING)
  );
  sheet.row++;

  const totalRow = (label: string, items: SummaryItems, amount: BillFigures, formula: (c: string) => string) => {
    sheet.band(0, FIRST_QTY - 1, label, TOTAL);
    FIGURES.forEach(([key], i) => {
      const c = FIRST_QTY + i * 2;
      const qty = Math.round(items.reduce((s, item) => s + item.qty[key], 0) * 1000) / 1000;
      sheet.put(c, qty, { ...TOTAL, format: QTY }, formula(col(c)));
      sheet.put(c + 1, amount[key], { ...TOTAL, format: moneyFormat(amount[key]) }, formula(col(c + 1)));
    });
    return ++sheet.row;
  };

  const hasSubTotals = head.groups.length > 1;
  const groupRows = head.groups.map((group) => {
    if (hasSubTotals) {
      sheet.band(0, LAST, group.label, { bold: true });
      sheet.row++;
    }
    const first = sheet.row + 1;
    group.items.forEach(({ item, name, qty, amount }, index) => {
      const r = sheet.row + 1;
      sheet.put(0, index + 1, { align: "center" });
      sheet.put(1, item.description);
      sheet.put(2, name || "-", { align: "center" });
      sheet.put(3, item.rate, { format: moneyFormat(item.rate) });
      sheet.height(Math.max(Math.ceil(item.description.length / 44), Math.ceil(name.length / 26)));
      // Columns: E/F contract, G/H previous, I/J current, K/L cumulative, M/N balance.
      // "Previous" is the sum of earlier bills, each rounded on its own, so it stays a value.
      const formulas: Record<keyof BillFigures, [string?, string?]> = {
        contract: [undefined, `ROUND(D${r}*E${r},2)`],
        previous: [],
        current: [undefined, `ROUND(D${r}*I${r},2)`],
        cumulative: [`G${r}+I${r}`, `H${r}+J${r}`],
        balance: [`E${r}-K${r}`, `F${r}-L${r}`]
      };
      FIGURES.forEach(([key], i) => {
        sheet.put(FIRST_QTY + i * 2, qty[key], { format: QTY }, formulas[key][0]);
        sheet.put(FIRST_QTY + i * 2 + 1, amount[key], { format: moneyFormat(amount[key]) }, formulas[key][1]);
      });
      sheet.row++;
    });
    const last = sheet.row;
    return totalRow(hasSubTotals ? `Sub Total - ${group.label}` : "Total", group.items, group.amount, (c) => `SUM(${c}${first}:${c}${last})`);
  });
  const total = hasSubTotals
    ? totalRow(
        `Total (${head.groups.map((g) => g.label).join(" + ")})`,
        head.groups.flatMap((g) => g.items),
        head.amount,
        (c) => groupRows.map((r) => `${c}${r}`).join("+")
      )
    : groupRows[0];
  sheet.row++;
  return { total, groupRows };
}

const CONSULTANT = "For, M/s GEO DESIGNS AND RESEARCH PVT. LTD.";

/** The top of the bill, as on the client's format: title, invoice no. and date, client, work and period. */
function writeBillTop(sheet: BillSheet, last: number, { entry, project }: BillExcelParams) {
  const plain: Style = { box: false, bold: true };
  sheet.band(0, last, entry.billNo ? "TAX INVOICE" : "PROFORMA INVOICE", { ...plain, align: "center", size: 14 });
  sheet.row += 2;
  const date = entry.date ? new Date(entry.date).toLocaleDateString("en-GB").replace(/\//g, ".") : "-";
  sheet.band(0, last - 1, [entry.billNo && `Bill No.: ${entry.billNo}`, entry.raBillNo].filter(Boolean).join("     "), plain);
  sheet.put(last, `Date: ${date}`, { ...plain, align: "right" });
  sheet.row += 2;
  sheet.band(0, last, "To,", plain);
  sheet.row++;
  for (const value of billToText(project).split("\n")) {
    if (!value.trim()) continue;
    sheet.band(0, last, value, plain);
    sheet.row++;
  }
  sheet.row++;
  for (const [label, value] of [
    ["Project Name :-", project?.nameOfWork || project?.name],
    ["Work Order No. :", project?.workOrderNumber],
    ["Consultant Name:", CONSULTANT],
    ["Billing Period", entry.month]
  ]) {
    if (!value?.trim()) continue;
    sheet.put(0, label, plain);
    sheet.band(1, last, value, plain);
    sheet.fit(0, label);
    sheet.row++;
  }
}

/** PAN and our GST No. as the last row of the bill's box, then the signature. */
function writeBillFoot(sheet: BillSheet, last: number, project?: FinancialProjectSummary) {
  const middle = Math.floor(last / 2);
  sheet.band(0, middle, `PAN No: ${project?.panTanNumber || "-"}`, { bold: true });
  sheet.band(middle + 1, last, `GST No: ${billGstNumber(project) || "-"}`, { bold: true, align: "right" });
  sheet.row += 2;
  for (const value of [CONSULTANT, "", "", "", "Authorised Signatory"]) {
    sheet.band(0, last, value, { box: false, bold: true });
    sheet.row++;
  }
}

/**
 * GST, total with GST, and (for this bill's column only) TDS and the net amount, under the claim on
 * Excel row `basicRow`. `columns` pairs each column with the claim in it. `clientFormat`: as on the
 * client's head-wise bill — under "TAXES AND DUTIES", ending at the total including taxes, with no TDS.
 */
function writeTaxes(
  sheet: BillSheet,
  contract: BillingContract,
  gstMode: BillingContract["gstMode"],
  basicRow: number,
  columns: Array<[number, number]>,
  last: number,
  billColumn: number,
  clientFormat = false
) {
  const row = (label: string, cells: Array<[number, number, string]>, bold = false, first = "") => {
    for (let c = 0; c <= last; c++) sheet.put(c, c === 1 ? label : c === 0 ? first : "", { bold });
    for (const [c, value, formula] of cells) sheet.put(c, value, { bold, format: clientFormat ? PAISE : moneyFormat(value) }, formula);
    return ++sheet.row;
  };
  if (clientFormat) {
    sheet.band(0, 1, "TAXES AND DUTIES", { bold: true });
    for (let c = 2; c <= last; c++) sheet.put(c, "");
    sheet.row++;
  }
  const totals = columns.map(([c, basic]) => ({ c, letter: col(c), ...billTotals(contract, basic, gstMode) }));
  const firstTax = sheet.row + 1;
  gstLines(gstMode, 0).forEach(({ label }, i) =>
    row(
      clientFormat ? label : `Add: ${label}`,
      totals.map((t) => [
        t.c,
        gstLines(gstMode, t.gst)[i].amount,
        `ROUND(${t.letter}${basicRow}*${gstMode === "IGST" ? 18 : 9}%,2)`
      ]),
      false,
      clientFormat && i === 0 ? "ADD:-" : ""
    )
  );
  const lastTax = sheet.row;
  const withGst = row(
    clientFormat ? "Total Cost including Taxes(INR)" : "Total with GST",
    totals.map((t) => [t.c, t.total, `ROUND(${t.letter}${basicRow}+SUM(${t.letter}${firstTax}:${t.letter}${lastTax}),2)`]),
    true
  );
  const bill = totals.find((t) => t.c === billColumn);
  if (!clientFormat && bill && bill.tds > 0) {
    const tds = row(`Less: TDS @ ${contract.tdsPercent}% (before GST)`, [
      [bill.c, bill.tds, `ROUND(${bill.letter}${basicRow}*${contract.tdsPercent}%,2)`]
    ]);
    row("Net amount payable", [[bill.c, bill.net, `${bill.letter}${withGst}-${bill.letter}${tds}`]], true);
  }
}

function percentageWorkbook(params: BillExcelParams) {
  const { entry, contract, previous, project } = params;
  const p = buildPercentageSummary(contract, previous, entry.contractorCost);
  const sheet = new BillSheet([16, 62, 24]);
  writeBillTop(sheet, 2, params);
  ["Sr No.", "Description", "Amount (Rs)"].forEach((text, c) => sheet.put(c, text, HEADING));
  sheet.row++;
  const first = sheet.row + 1;
  const lines: Array<[string, number, string?]> = [
    ["Total cost incurred up to this bill (Contractor's RA bill)", p.contractorCost],
    [`Charges (${contract.percentage}%)`, p.fee, `ROUND(C${first}*${contract.percentage}%,2)`],
    ["Amount up to previous RA bill", p.previous],
    ["Amount payable for this RA bill", entry.basicAmountClaimed, `C${first + 1}-C${first + 2}`]
  ];
  lines.forEach(([label, value, formula], i) => {
    const bold = i === 3;
    sheet.put(0, i < 3 ? i + 1 : "", { align: "center" });
    sheet.put(1, label, { bold });
    sheet.put(2, value, { bold, format: moneyFormat(value) }, formula);
    sheet.row++;
  });
  writeTaxes(sheet, contract, entry.gstMode ?? contract.gstMode, sheet.row, [[2, entry.basicAmountClaimed]], 2, 2);
  writeBillFoot(sheet, 2, project);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet.finish(), "Bill");
  return workbook;
}

/** The bill as an Excel file laid out like the client's own: a summary, then every person and item with totals. */
export function buildDetailedBillWorkbook(params: BillExcelParams) {
  const { entry, contract, previous, project } = params;
  if (contract.type === "PERCENTAGE") return percentageWorkbook(params);

  const { heads, total } = buildBillSummary(contract, previous, entry.lines);
  // The detail sheets are written first, because the summary's formulas point at their total rows.
  const places = new Map<string, { sheetName: string; total: number; groupRows: number[] }>();
  const details: Array<[string, XLSX.WorkSheet]> = [];
  for (const [sheetName, codes] of SHEETS) {
    const onSheet = heads.filter((h) => codes.includes(h.groups[0].items[0].item.head));
    if (!onSheet.length) continue;
    const sheet = new BillSheet(ITEM_WIDTHS);
    for (const value of [
      project?.nameOfWork || project?.name,
      entry.raBillNo && `INVOICE NO: ${entry.raBillNo}`,
      entry.month && `Month: ${entry.month}`
    ]) {
      if (!value) continue;
      sheet.band(0, LAST, value, { box: false, bold: true, align: "center", size: 11 });
      sheet.row++;
    }
    sheet.row++;
    for (const head of onSheet) places.set(head.no, { sheetName, ...writeHead(sheet, head) });
    details.push([sheetName, sheet.finish()]);
  }

  const summary = new BillSheet([16, 46, 20, 20, 20, 22]);
  writeBillTop(summary, 5, params);
  [
    "S. No.",
    "Description",
    "As per Contract (Rs.)",
    "Claim Till Last Invoice (Rs)",
    "This Invoice Claim (Rs)",
    "Cumulative Amount Claimed (Rs)"
  ].forEach((text, c) => summary.put(c, text, HEADING));
  summary.height(2);
  summary.row++;
  const columns = FIGURES.slice(0, 4).map(([key]) => key);
  // One row per group, as on the client's bill: Key and Sub-Professional staff are separate rows.
  const rows = summaryRows(heads).map(({ no, head, group, index }) => {
    const { sheetName, total: totalAt, groupRows } = places.get(head.no)!;
    const at = head.groups.length > 1 ? groupRows[index] : totalAt;
    summary.put(0, no, { align: "center" });
    summary.put(1, group.title);
    columns.forEach((key, i) =>
      summary.put(i + 2, group.amount[key], { format: PAISE }, `'${sheetName}'!${col(FIRST_QTY + i * 2 + 1)}${at}`)
    );
    return ++summary.row;
  });
  summary.put(0, "", TOTAL);
  summary.put(1, "Total Cost (INR)", { ...TOTAL, align: "left" });
  columns.forEach((key, i) => summary.put(i + 2, total[key], { ...TOTAL, format: PAISE }, rows.map((r) => `${col(i + 2)}${r}`).join("+")));
  summary.row++;
  const totalRow = summary.row;

  const extra = escalationRows(total, entry);
  if (extra) {
    const { escalation, grandTotal } = extra;
    const at = totalRow + 1;
    // Till last invoice is typed in; the rest stay formulas, so changing either in Excel updates the bill.
    const formulas = { previous: undefined, current: `ROUND(E${totalRow}*${entry.escalationPercent}%,2)`, cumulative: `D${at}+E${at}` };
    summary.band(0, 2, escalation.label.replace(/^Add: /, "ADD:-"));
    (["previous", "current", "cumulative"] as const).forEach((key, i) =>
      summary.put(i + 3, escalation.amount[key] ?? 0, { format: PAISE }, formulas[key])
    );
    summary.row++;
    summary.band(0, 1, grandTotal.label, { ...TOTAL, align: "left" });
    columns.forEach((key, i) => {
      const c = col(i + 2);
      summary.put(i + 2, grandTotal.amount[key] ?? 0, { ...TOTAL, format: PAISE }, key === "contract" ? `${c}${totalRow}` : `${c}${totalRow}+${c}${at}`);
    });
    summary.row++;
  }
  const claim = { ...total, ...extra?.grandTotal.amount };
  writeTaxes(
    summary,
    contract,
    entry.gstMode ?? contract.gstMode,
    summary.row,
    [[3, claim.previous], [4, claim.current], [5, claim.cumulative]],
    5,
    4,
    true
  );
  writeBillFoot(summary, 5, project);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, summary.finish(), "Summary");
  for (const [name, sheet] of details) XLSX.utils.book_append_sheet(workbook, sheet, name);
  return workbook;
}

export function downloadDetailedBillExcel(params: BillExcelParams) {
  const { entry, project } = params;
  const name = [entry.raBillNo || entry.billNo || "RA-Bill", project?.projectNumber].filter(Boolean).join("_");
  XLSX.writeFile(buildDetailedBillWorkbook(params), `${name.replace(/[^\w-]+/g, "_")}.xlsx`);
}
