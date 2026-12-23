import * as XLSX from "xlsx";
import { parseExcelDate } from "./asset-import";
import { applyAutoCalc, emptyBillForm, type BillFormState } from "@/components/billing/BillFormFields";

export const BILLING_IMPORT_HEADERS = [
  "Date",
  "RA Bill No.",
  "Bill No.",
  "Month",
  "Basic Amount Claimed",
  "Basic Amount Passed by Client",
  "TDS",
  "1% Cess",
  "SD / Retention Money",
  "GST",
  "Chq. Amt",
  "GST Received"
] as const;

type FieldKey =
  | "date"
  | "raBillNo"
  | "billNo"
  | "month"
  | "basicAmountClaimed"
  | "basicAmountPassed"
  | "gstAmount"
  | "totalAmount"
  | "tds"
  | "cess"
  | "sdRetention"
  | "gstDeduction"
  | "amountToReceive"
  | "chequeAmount"
  | "amountHold"
  | "gstReceived";

/** Worked out like Add Bill when the sheet has no figures in that column; otherwise copied as it is (blank = 0). */
const SHEET_FIGURES = ["gstAmount", "totalAmount", "amountToReceive", "amountHold"] as const;
const AMOUNT_FIELDS: FieldKey[] = [
  "basicAmountClaimed",
  "basicAmountPassed",
  ...SHEET_FIGURES,
  "tds",
  "cess",
  "sdRetention",
  "gstDeduction",
  "chequeAmount",
  "gstReceived"
];

const HEADER_ALIASES: Record<string, FieldKey> = {
  date: "date",
  "bill date": "date",
  "ra bill no": "raBillNo",
  "ra bill no.": "raBillNo",
  "ra bill number": "raBillNo",
  "ra bill": "raBillNo",
  "bill no": "billNo",
  "bill no.": "billNo",
  "bill number": "billNo",
  "tax inv. no.": "billNo",
  "tax inv no": "billNo",
  "tax invoice no.": "billNo",
  "tax bill no.": "billNo",
  month: "month",
  "billing month": "month",
  "basic amount claimed": "basicAmountClaimed",
  "amount claimed": "basicAmountClaimed",
  claimed: "basicAmountClaimed",
  "basic amount passed by client": "basicAmountPassed",
  "basic amount passed": "basicAmountPassed",
  "amount passed": "basicAmountPassed",
  "amount passed by client": "basicAmountPassed",
  passed: "basicAmountPassed",
  "18% gst": "gstAmount",
  "total amount": "totalAmount",
  tds: "tds",
  "tds (10%)": "tds",
  "1% cess": "cess",
  "1%cess": "cess",
  "cess 1%": "cess",
  "l. cess 1%": "cess",
  cess: "cess",
  "sd / retention money": "sdRetention",
  "sd/retention money": "sdRetention",
  "sd retention money": "sdRetention",
  "retention money": "sdRetention",
  sd: "sdRetention",
  retention: "sdRetention",
  gst: "gstDeduction",
  "gst (deduction)": "gstDeduction",
  "gst (2%)": "gstDeduction",
  "gst tds": "gstDeduction",
  "amount to be received": "amountToReceive",
  "amount receivable": "amountToReceive",
  "amt hold": "amountHold",
  "amount hold": "amountHold",
  "chq. amt": "chequeAmount",
  "chq amt": "chequeAmount",
  "cheque amount": "chequeAmount",
  "gst received": "gstReceived",
  "gst received amt": "gstReceived",
  "gst released": "gstReceived"
};

function normalizeHeader(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function cellString(value: unknown) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function cellNumberString(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  // "45,97,008" (Indian commas) is common in typed registers.
  const num = typeof value === "number" ? value : Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(num) ? String(num) : "";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A month typed as text stays as it is; a month stored as an Excel date becomes "Feb-26". */
function monthText(value: unknown) {
  if (typeof value !== "number" || value < 20000 || value > 80000) return cellString(value);
  const date = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000);
  return `${MONTHS[date.getUTCMonth()]}-${String(date.getUTCFullYear()).slice(2)}`;
}

function isRowEmpty(values: unknown[]) {
  return values.every((value) => cellString(value) === "");
}

function parseBillingDateCell(value: unknown): { date: string; error?: string } {
  if (value === null || value === undefined || value === "") return { date: "" };
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // Shift by 12h before reading the local day so a few-minute reader skew around midnight can't move it.
    const noon = new Date(value.getTime() + 12 * 60 * 60 * 1000);
    const y = noon.getFullYear();
    const m = String(noon.getMonth() + 1).padStart(2, "0");
    const d = String(noon.getDate()).padStart(2, "0");
    return { date: `${y}-${m}-${d}` };
  }
  const text = cellString(value);
  // "23..05.2024" — a doubled dot is a typing slip, not a different date.
  const dmy = text.match(/^(\d{1,2})[/.-]+(\d{1,2})[/.-]+(\d{4})$/);
  if (dmy) {
    return { date: `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}` };
  }
  const parsed = parseExcelDate(value);
  if (parsed) return { date: parsed };
  if (text) return { date: "", error: `Invalid Date "${text}" — use dd/mm/yyyy` };
  return { date: "" };
}

export type ParsedBillingImportRow = {
  excelRow: number;
  form: BillFormState;
};

export type BillingImportParseIssue = { excelRow: number; message: string };

/** Downloads a sample Excel for bulk bill entry — only the manual fields; everything auto-calculated is left out. */
export function downloadBillingImportTemplate() {
  const sample = {
    Date: "05/08/2025",
    "RA Bill No.": "RA-12",
    "Bill No.": "12",
    Month: "August 2025",
    "Basic Amount Claimed": 100000,
    "Basic Amount Passed by Client": 95000,
    TDS: 1900,
    "SD / Retention Money": 4750,
    GST: 1900,
    "Chq. Amt": 100000,
    "GST Received": 17100
  };
  const sheet = XLSX.utils.json_to_sheet([sample], { header: [...BILLING_IMPORT_HEADERS] });
  sheet["!cols"] = [14, 16, 12, 18, 20, 26, 12, 12, 18, 12, 14, 14].map((wch) => ({ wch }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Bills");

  const guide = XLSX.utils.aoa_to_sheet([
    ["Billing — Excel Import Guide"],
    [],
    ["Nothing is required — fill in whatever applies, leave the rest blank."],
    [],
    ["Date", "dd/mm/yyyy (preferred) or an Excel date cell"],
    [
      "Basic Amount Claimed / Passed",
      "18% GST, Total Amount, Credit Note and Amount to be Received are all calculated automatically — don't add columns for those"
    ],
    ["TDS / SD / GST / Chq. Amt / GST Received", "Enter these directly — contract-specific, no fixed formula"],
    ["1% Cess", "Only on bills that have it: the cess amount (1% of the Total Amount). Leave blank for bills without cess"],
    [],
    ["Import behaviour"],
    [
      "1",
      "Valid rows are saved; a row with a problem (e.g. an unreadable date) is skipped and its reason is shown — other rows still import."
    ]
  ]);
  XLSX.utils.book_append_sheet(workbook, guide, "Guide");
  XLSX.writeFile(workbook, "billing-import-sample.xlsx");
}

type SheetMatrix = (string | number | boolean | Date | null)[][];

// Registers often have a title block (Work Order, Project No. ...) above the headings,
// so the heading row is the first one that names at least three known columns.
// A heading used twice (e.g. a second "GST" beside the Difference column) keeps its first column.
function mapColumns(row: unknown[]) {
  const map = new Map<number, FieldKey>();
  const seen = new Set<FieldKey>();
  row.forEach((header, index) => {
    const key = HEADER_ALIASES[normalizeHeader(header)];
    if (key && !seen.has(key)) {
      seen.add(key);
      map.set(index, key);
    }
  });
  return map;
}

/** Our project numbers, e.g. GSAE2501R, written beside "PROJECT NO." in the title block. */
const PROJECT_NUMBER = /^GS[A-Z]{2}\d{4}[A-Z]$/i;

/** The first amount to the right of "PROJECT COST:" in the title block; 0 when it is blank. */
function titleProjectCost(titleRows: SheetMatrix) {
  for (const row of titleRows) {
    const label = (row ?? []).findIndex((cell) => /project\s*cost/i.test(cellString(cell)));
    if (label < 0) continue;
    const amount = row.slice(label + 1).map(cellNumberString).find((value) => value !== "");
    return amount ? Number(amount) : 0;
  }
  return 0;
}

function parseBillingSheet(matrix: SheetMatrix): {
  rows: ParsedBillingImportRow[];
  errors: BillingImportParseIssue[];
  projectNumber: string;
  projectCost: number;
} {
  if (!matrix.length) {
    return { rows: [], errors: [{ excelRow: 0, message: "Excel sheet is empty" }], projectNumber: "", projectCost: 0 };
  }
  const headerIndex = matrix.findIndex((row) => mapColumns(row ?? []).size >= 3);
  if (headerIndex < 0) {
    return {
      rows: [],
      errors: [{ excelRow: 0, message: `No heading row found — it needs columns like ${BILLING_IMPORT_HEADERS.slice(0, 5).join(", ")}` }],
      projectNumber: "",
      projectCost: 0
    };
  }
  const projectNumber =
    matrix
      .slice(0, headerIndex)
      .flat()
      .map(cellString)
      .find((value) => PROJECT_NUMBER.test(value))
      ?.toUpperCase() ?? "";
  const columnMap = mapColumns(matrix[headerIndex]);

  // Nothing from the TOTAL line ("TOTAL", "TOTAL :" or "GRAND TOTAL") down is a bill (notes, differences, GST received...).
  // A part total such as "TOTAL (A)" sits between two blocks of bills, so only that line is skipped.
  // The label is in the first columns; a note far to the right (e.g. "Total Diff") is not a TOTAL line.
  const isPartTotal = (text: string) => /^total\s*\(/i.test(text);
  const labels = (row: unknown[] | undefined) => (row ?? []).slice(0, 4).map(cellString);
  let endIndex = matrix.findIndex(
    (row, index) => index > headerIndex && labels(row).some((t) => /^(grand\s+)?total\b/i.test(t) && !isPartTotal(t))
  );
  if (endIndex < 0) endIndex = matrix.length;
  const billLines = matrix.slice(headerIndex + 1, endIndex);
  const sheetColumns = new Set<FieldKey>();
  columnMap.forEach((field, colIndex) => {
    if (billLines.some((row) => cellNumberString(row?.[colIndex]) !== "")) sheetColumns.add(field);
  });

  const rows: ParsedBillingImportRow[] = [];
  const errors: BillingImportParseIssue[] = [];

  for (let i = headerIndex + 1; i < endIndex; i += 1) {
    const excelRow = i + 1;
    const values = matrix[i] ?? [];
    if (isRowEmpty(values)) continue;
    if (labels(values).some(isPartTotal)) continue;

    const raw: Partial<Record<FieldKey, unknown>> = {};
    columnMap.forEach((field, colIndex) => {
      raw[field] = values[colIndex];
    });
    // A line with no amounts and no RA bill number is not a bill (an empty row of zeros, a cancelled number).
    const hasAmount = AMOUNT_FIELDS.some((field) => Number(cellNumberString(raw[field])) !== 0);
    if (!hasAmount && !cellString(raw.raBillNo)) continue;

    const dateResult = parseBillingDateCell(raw.date);
    if (dateResult.error) {
      errors.push({ excelRow, message: dateResult.error });
      continue;
    }

    let form: BillFormState = {
      ...emptyBillForm,
      date: dateResult.date,
      raBillNo: cellString(raw.raBillNo),
      billNo: cellString(raw.billNo),
      month: monthText(raw.month),
      basicAmountClaimed: cellNumberString(raw.basicAmountClaimed),
      basicAmountPassed: cellNumberString(raw.basicAmountPassed),
      tds: cellNumberString(raw.tds),
      addCess: Number(cellNumberString(raw.cess)) ? "yes" : "",
      sdRetention: cellNumberString(raw.sdRetention),
      gstDeduction: cellNumberString(raw.gstDeduction),
      chequeAmount: cellNumberString(raw.chequeAmount),
      gstReceived: cellNumberString(raw.gstReceived)
    };
    // Same auto-calc chain the Add Bill form uses as you type: claim -> GST/Total/Credit,
    // then TDS -> Amount to be Received, then Chq. Amt -> Amt Hold.
    form = applyAutoCalc(form, "basicAmountClaimed");
    // The register's cess as it is, where the bill has one.
    if (form.addCess) form = { ...form, cess: cellNumberString(raw.cess) };
    form = applyAutoCalc(form, "tds");
    form = applyAutoCalc(form, "chequeAmount");

    // The register's own figures win over the worked-out ones, so the bills add up to its TOTAL line.
    for (const field of SHEET_FIGURES) {
      if (sheetColumns.has(field)) form = { ...form, [field]: cellNumberString(raw[field]) };
    }

    rows.push({ excelRow, form });
  }

  return { rows, errors, projectNumber, projectCost: titleProjectCost(matrix.slice(0, headerIndex)) };
}

function sheetMatrix(workbook: XLSX.WorkBook, name: string): SheetMatrix {
  return XLSX.utils.sheet_to_json<SheetMatrix[number]>(workbook.Sheets[name], { header: 1, defval: "", raw: true });
}

/** Parse an uploaded Excel into rows ready to send, with the same auto-calc chain the Add Bill form uses. */
export function readBillingImportFile(file: ArrayBuffer): {
  rows: ParsedBillingImportRow[];
  errors: BillingImportParseIssue[];
} {
  // cellDates stays off on purpose — see asset-import.ts / letter-import.ts for why.
  const workbook = XLSX.read(file, { type: "array", cellDates: false });
  const sheetName = workbook.SheetNames.find((name) => name.toLowerCase() !== "guide") ?? workbook.SheetNames[0];
  if (!sheetName) {
    return { rows: [], errors: [{ excelRow: 0, message: "Excel file has no sheets" }] };
  }
  const { rows, errors } = parseBillingSheet(sheetMatrix(workbook, sheetName));
  return { rows, errors };
}

export type BillingWorkbookSheet = {
  sheetName: string;
  projectNumber: string;
  /** From "PROJECT COST:" in the title block — used when the project has to be added. */
  projectCost: number;
  rows: ParsedBillingImportRow[];
  errors: BillingImportParseIssue[];
};

/**
 * A workbook with one bill register per project (like the AE Details file): every sheet that names a
 * project number in its title block. Summary and blank format sheets name none, so they are left out.
 */
export function readBillingWorkbook(file: ArrayBuffer): BillingWorkbookSheet[] {
  const workbook = XLSX.read(file, { type: "array", cellDates: false });
  return workbook.SheetNames.map((sheetName) => ({ sheetName, ...parseBillingSheet(sheetMatrix(workbook, sheetName)) })).filter(
    (sheet) => sheet.projectNumber
  );
}
