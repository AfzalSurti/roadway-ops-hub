import XLSX from "xlsx-js-style";
import type { BillingContract, BillingHead, FinancialProjectSummary, ProjectBillingEntry } from "@/lib/domain";
import {
  billTotals,
  buildBillSummary,
  buildPercentageSummary,
  escalationRows,
  gstLines,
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
      sheet.put(c + 1, amount[key], TOTAL, formula(col(c + 1)));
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
        contract: [undefined, `ROUND(D${r}*E${r},0)`],
        previous: [],
        current: [undefined, `ROUND(D${r}*I${r},0)`],
        cumulative: [`G${r}+I${r}`, `H${r}+J${r}`],
        balance: [`E${r}-K${r}`, `F${r}-L${r}`]
      };
      FIGURES.forEach(([key], i) => {
        sheet.put(FIRST_QTY + i * 2, qty[key], { format: QTY }, formulas[key][0]);
        sheet.put(FIRST_QTY + i * 2 + 1, amount[key], {}, formulas[key][1]);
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

/** The top of the bill: invoice title, numbers, client and work. */
function writeBillTop(sheet: BillSheet, last: number, { entry, project }: BillExcelParams) {
  const text = (value: string, style: Style = { box: false }) => {
    sheet.band(0, last, value, style);
    sheet.row++;
  };
  text(entry.billNo ? "TAX INVOICE" : "PROFORMA INVOICE", { box: false, bold: true, align: "center", size: 14 });
  sheet.row++;
  const date = entry.date ? new Date(entry.date).toLocaleDateString("en-GB").replace(/\//g, ".") : "-";
  text([entry.billNo && `Bill No.: ${entry.billNo}`, entry.raBillNo, `Date: ${date}`].filter(Boolean).join("     "), { box: false, bold: true });
  text("To,", { box: false, bold: true });
  for (const value of [project?.designation, project?.department, project?.billingName, project?.addressWithPincode]) {
    if (value?.trim()) text(value);
  }
  sheet.row++;
  for (const [label, value] of [
    ["Name of Work", project?.nameOfWork || project?.name],
    ["Work Order No.", project?.workOrderNumber],
    ["Billing Period", entry.month]
  ]) {
    if (value?.trim()) text(`${label}: ${value}`, { box: false, bold: true });
  }
  sheet.row++;
}

function writeBillFoot(sheet: BillSheet, last: number, project?: FinancialProjectSummary) {
  for (const value of [
    "",
    `PAN No: ${project?.panTanNumber || "-"}     GST No: ${project?.gstNumber || "-"}`,
    "",
    "Geo Designs & Research Pvt. Ltd.",
    "",
    "",
    "[Authorized Signatory]"
  ]) {
    sheet.band(0, last, value, { box: false, bold: true });
    sheet.row++;
  }
}

/**
 * GST, total with GST, and (for this bill's column only) TDS and the net amount, under the claim on
 * Excel row `basicRow`. `columns` pairs each column with the claim in it.
 */
function writeTaxes(
  sheet: BillSheet,
  contract: BillingContract,
  gstMode: BillingContract["gstMode"],
  basicRow: number,
  columns: Array<[number, number]>,
  last: number,
  billColumn: number
) {
  const row = (label: string, cells: Array<[number, number, string]>, bold = false) => {
    for (let c = 0; c <= last; c++) sheet.put(c, c === 1 ? label : "", { bold });
    for (const [c, value, formula] of cells) sheet.put(c, value, { bold, format: moneyFormat(value) }, formula);
    return ++sheet.row;
  };
  const totals = columns.map(([c, basic]) => ({ c, letter: col(c), ...billTotals(contract, basic, gstMode) }));
  const firstTax = sheet.row + 1;
  gstLines(gstMode, 0).forEach(({ label }, i) =>
    row(
      `Add: ${label}`,
      totals.map((t) => [
        t.c,
        gstLines(gstMode, t.gst)[i].amount,
        gstMode === "IGST" ? `ROUND(${t.letter}${basicRow}*18%,2)` : `ROUND(${t.letter}${basicRow}*9%,0)`
      ])
    )
  );
  const lastTax = sheet.row;
  const withGst = row(
    "Total with GST",
    totals.map((t) => [t.c, t.total, `ROUND(${t.letter}${basicRow}+SUM(${t.letter}${firstTax}:${t.letter}${lastTax}),0)`]),
    true
  );
  const bill = totals.find((t) => t.c === billColumn);
  if (bill && bill.tds > 0) {
    const tds = row(`Less: TDS @ ${contract.tdsPercent}% (before GST)`, [
      [bill.c, bill.tds, `ROUNDUP(ROUND(${bill.letter}${basicRow}*${contract.tdsPercent}%,4),-1)`]
    ]);
    row("Net amount payable", [[bill.c, bill.net, `${bill.letter}${withGst}-${bill.letter}${tds}`]], true);
  }
}

function percentageWorkbook(params: BillExcelParams) {
  const { entry, contract, previous, project } = params;
  const p = buildPercentageSummary(contract, previous, entry.contractorCost);
  const sheet = new BillSheet([8, 70, 24]);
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

  const summary = new BillSheet([8, 52, 20, 20, 20, 22]);
  writeBillTop(summary, 5, params);
  [
    "S. No.",
    "Description",
    "As per Contract (Rs)",
    "Claim Till Last Invoice (Rs)",
    "This Invoice Claim (Rs)",
    "Cumulative Amount Claimed (Rs)"
  ].forEach((text, c) => summary.put(c, text, HEADING));
  summary.height(2);
  summary.row++;
  const columns = FIGURES.slice(0, 4).map(([key]) => key);
  const headRows: number[] = [];
  for (const head of heads) {
    const { sheetName, total: totalAt, groupRows } = places.get(head.no)!;
    const write = (no: string, label: string, amount: BillFigures, at: number, style: Style) => {
      summary.put(0, no, { ...style, align: "center" });
      summary.put(1, label, style);
      columns.forEach((key, i) => summary.put(i + 2, amount[key], style, `'${sheetName}'!${col(FIRST_QTY + i * 2 + 1)}${at}`));
      return ++summary.row;
    };
    // Remuneration shows its Key and Sub-Professional totals under it, as on the client's bill.
    const hasGroups = head.groups.length > 1;
    headRows.push(write(`${head.no}.`, head.title, head.amount, totalAt, { bold: hasGroups }));
    if (hasGroups) head.groups.forEach((g, i) => write("", `      ${g.label}`, g.amount, groupRows[i], { italic: true }));
  }
  summary.put(0, "", TOTAL);
  summary.put(1, "Total Cost (INR)", { ...TOTAL, align: "left" });
  columns.forEach((key, i) => summary.put(i + 2, total[key], TOTAL, headRows.map((r) => `${col(i + 2)}${r}`).join("+")));
  summary.row++;
  const totalRow = summary.row;

  const extra = escalationRows(total, entry);
  if (extra) {
    const { escalation, grandTotal } = extra;
    const at = totalRow + 1;
    // Till last invoice is typed in; the rest stay formulas, so changing either in Excel updates the bill.
    const formulas = { previous: undefined, current: `ROUND(E${totalRow}*${entry.escalationPercent}%,2)`, cumulative: `D${at}+E${at}` };
    summary.put(0, "");
    summary.put(1, escalation.label);
    summary.height(Math.ceil((escalation.label.length * 1.1) / 52));
    summary.put(2, "");
    (["previous", "current", "cumulative"] as const).forEach((key, i) => {
      const value = escalation.amount[key] ?? 0;
      summary.put(i + 3, value, { format: moneyFormat(value) }, formulas[key]);
    });
    summary.row++;
    summary.put(0, "", TOTAL);
    summary.put(1, grandTotal.label, { ...TOTAL, align: "left" });
    columns.forEach((key, i) => {
      const value = grandTotal.amount[key] ?? 0;
      const c = col(i + 2);
      summary.put(i + 2, value, { ...TOTAL, format: moneyFormat(value) }, key === "contract" ? `${c}${totalRow}` : `${c}${totalRow}+${c}${at}`);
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
    4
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
