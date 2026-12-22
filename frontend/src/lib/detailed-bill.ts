import type { BillingContract, BillingHead, BillingItem, BillingLine, FinancialProjectSummary, ProjectBillingEntry } from "@/lib/domain";

/**
 * The bill heads in the order the client prints them. Key and Sub-Professional staff are entered
 * separately but are one head, "Remuneration", on the bill's summary.
 */
/** `summary`: the group's row name on the bill's summary page, where Key and Sub-Professional staff are separate rows. */
export const BILL_HEADS: Array<{
  title: string;
  groups: Array<{ head: BillingHead; label: string; unit: string; summary?: string }>;
}> = [
  {
    title: "Remuneration for Local Professional Staff",
    groups: [
      { head: "KEY_STAFF", label: "Key Professional Staff", unit: "MM", summary: "Remuneration for Professional Staff" },
      { head: "SUB_STAFF", label: "Sub-Professional Staff", unit: "MM" }
    ]
  },
  { title: "Supporting Staff", groups: [{ head: "SUPPORT_STAFF", label: "Supporting Staff", unit: "MM" }] },
  { title: "Transportation", groups: [{ head: "TRANSPORT", label: "Transportation", unit: "Months" }] },
  { title: "Duty travel to site", groups: [{ head: "DUTY_TRAVEL", label: "Duty travel to site", unit: "Trips" }] },
  { title: "Office Rent", groups: [{ head: "OFFICE_RENT", label: "Office Rent", unit: "Months" }] },
  {
    title: "Office Supplies, Utilities and Communication",
    groups: [{ head: "OFFICE_SUPPLIES", label: "Office Supplies, Utilities and Communication", unit: "Months" }]
  },
  {
    title: "Office Furniture and Equipment",
    groups: [{ head: "FURNITURE", label: "Office Furniture and Equipment", unit: "Months" }]
  },
  { title: "Reports and Document Printing", groups: [{ head: "REPORTS", label: "Reports and Document Printing", unit: "Copies" }] },
  {
    title: "Survey Equipment with Survey Party and vehicle",
    groups: [{ head: "SURVEY", label: "Survey Equipment with Survey Party and vehicle", unit: "Km" }]
  },
  { title: "Contingencies", groups: [{ head: "CONTINGENCIES", label: "Contingencies", unit: "L.S." }] }
];

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

// The same arithmetic as the server's bill-calc.ts (which decides what is saved) — here only to preview
// a bill while it is being typed and to print it. detailed-bill.test.ts checks the two always agree.
const clean = (value: number) => Number(value.toFixed(4));
export const round2 = (value: number) => Math.round(clean(value * 100)) / 100;
export const itemAmount = (rate: number, qty: number) => round2(rate * qty);
export const percentageAmount = (cost: number, percentage: number) => round2((cost * percentage) / 100);
export const escalationAmount = (totalCost: number, percent: number) => round2((totalCost * percent) / 100);
export function gstOn(basic: number, mode: BillingContract["gstMode"]) {
  const gst = mode === "IGST" ? round2(basic * 0.18) : round2(round2(basic * 0.09) * 2);
  return { gst, total: round2(basic + gst) };
}
export const tdsOn = (basic: number, percent: number) => round2((basic * percent) / 100);
const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** Contract / till last bill / this bill / cumulative / balance — the columns of the client's bill. */
export type BillFigures = { contract: number; previous: number; current: number; cumulative: number; balance: number };
export type BillSummaryItem = { item: BillingItem; name: string; qty: BillFigures; amount: BillFigures };
export type BillSummaryGroup = { label: string; title: string; unit: string; items: BillSummaryItem[]; amount: BillFigures };
export type BillSummaryHead = { no: string; title: string; groups: BillSummaryGroup[]; amount: BillFigures };

const figures = (contract: number, previous: number, current: number): BillFigures => {
  const cumulative = round3(previous + current);
  return { contract, previous, current, cumulative, balance: round3(contract - cumulative) };
};
const sum = (rows: Array<{ amount: BillFigures }>) =>
  figures(
    rows.reduce((s, r) => s + r.amount.contract, 0),
    rows.reduce((s, r) => s + r.amount.previous, 0),
    rows.reduce((s, r) => s + r.amount.current, 0)
  );

/** The bills made before `entry` (or all of them, for a bill not saved yet). */
export function earlierBills(entries: ProjectBillingEntry[], entry?: ProjectBillingEntry | null) {
  return entries.filter((e) => e.isDetailed && (!entry || e.sortOrder < entry.sortOrder));
}

/**
 * A head-wise bill's full summary: each head's total, then each group (Key / Sub-Professional), then
 * every person or item. Nothing but the bill lines is stored — all the other columns come from here.
 */
export function buildBillSummary(contract: BillingContract, previous: ProjectBillingEntry[], current: BillingLine[]) {
  const previousLines = previous.flatMap((bill) => bill.lines);
  const toSummaryItem = (item: BillingItem): BillSummaryItem => {
    const before = previousLines.filter((l) => l.itemId === item.id);
    const now = current.find((l) => l.itemId === item.id);
    return {
      item,
      name: now?.name || item.name,
      qty: figures(item.contractQty, round3(before.reduce((s, l) => s + l.qty, item.openingQty)), now?.qty ?? 0),
      amount: figures(
        itemAmount(item.rate, item.contractQty),
        before.reduce((s, l) => s + l.amount, itemAmount(item.rate, item.openingQty)),
        now?.amount ?? 0
      )
    };
  };

  const heads: BillSummaryHead[] = [];
  for (const { title, groups: defs } of BILL_HEADS) {
    const groups = defs.flatMap(({ head, label, unit, summary }) => {
      const items = contract.items.filter((i) => i.head === head).map(toSummaryItem);
      return items.length ? [{ label, title: summary ?? label, unit, items, amount: sum(items) }] : [];
    });
    if (groups.length) heads.push({ no: ROMAN[heads.length], title, groups, amount: sum(groups) });
  }
  return { heads, total: sum(heads) };
}

export const ESCALATION_OPTIONS = [5, 10, 15, 20, 25, 30];

export type Escalation = Pick<ProjectBillingEntry, "escalationPercent" | "escalationPrevious" | "escalationNote">;
type SummaryRow = { label: string; amount: Partial<BillFigures> };

/**
 * The rows under a head-wise bill's total cost: escalation, then the grand total that GST is charged on.
 * null when the bill has no escalation, so it looks as it always did.
 */
export function escalationRows(total: BillFigures, bill: Escalation): { escalation: SummaryRow; grandTotal: SummaryRow } | null {
  const { escalationPercent, escalationPrevious, escalationNote } = bill;
  if (!escalationPercent && !escalationPrevious) return null;
  const now = escalationAmount(total.current, escalationPercent);
  const cumulative = round2(escalationPrevious + now);
  return {
    escalation: {
      label: `Add: ${escalationNote || `Escalation${escalationPercent ? ` @ ${escalationPercent}%` : ""} as per contract`}`,
      amount: { previous: escalationPrevious, current: now, cumulative }
    },
    grandTotal: {
      label: "Grand Total",
      amount: {
        contract: total.contract,
        previous: round2(total.previous + escalationPrevious),
        current: round2(total.current + now),
        cumulative: round2(total.cumulative + cumulative)
      }
    }
  };
}

/** What a new bill starts with, from the bill before it: the same GST and escalation, and all escalation billed so far. */
export function nextBillDefaults(contract: BillingContract, previous: ProjectBillingEntry[]) {
  const last = previous[previous.length - 1];
  const lastCost = (last?.lines ?? []).reduce((s, l) => s + l.amount, 0);
  return {
    gstMode: last?.gstMode ?? contract.gstMode,
    escalationPercent: last?.escalationPercent ?? 0,
    escalationPrevious: last ? round2(last.escalationPrevious + escalationAmount(lastCost, last.escalationPercent)) : 0,
    escalationNote: last?.escalationNote ?? ""
  };
}

/** The rows of the bill's summary page, numbered I, II...: one per group, so Key and Sub-Professional staff are separate. */
export function summaryRows(heads: BillSummaryHead[]) {
  return heads
    .flatMap((head) => head.groups.map((group, index) => ({ head, group, index })))
    .map((row, i) => ({ ...row, no: ROMAN[i] ?? String(i + 1) }));
}

/** A percentage bill: the fee on the contractor's total cost, less what was billed before. */
export function buildPercentageSummary(contract: BillingContract, previous: ProjectBillingEntry[], contractorCost: number) {
  const fee = percentageAmount(contractorCost, contract.percentage);
  const before = round2(previous.reduce((s, e) => s + e.basicAmountClaimed, contract.openingAmount));
  return { contractorCost, fee, previous: before, current: round2(fee - before) };
}

/** GST, total and TDS under a claim, as printed at the foot of the bill. */
export function billTotals(contract: BillingContract, basic: number, gstMode: BillingContract["gstMode"]) {
  const { gst, total } = gstOn(basic, gstMode);
  const tds = tdsOn(basic, contract.tdsPercent);
  return { basic, gst, total, tds, net: round2(total - tds) };
}

/** The tax lines shown on a bill: CGST + SGST, or IGST. */
export function gstLines(mode: BillingContract["gstMode"], gst: number) {
  return mode === "IGST"
    ? [{ label: "IGST @ 18%", amount: gst }]
    : [
        { label: "SGST @ 9%", amount: gst / 2 },
        { label: "CGST @ 9%", amount: gst / 2 }
      ];
}

/** Who a bill is addressed to, one line per row: the saved "Bill To", or else the project's own details. */
export function billToText(project?: Partial<FinancialProjectSummary>) {
  const saved = project?.billTo?.trim();
  if (saved) return saved;
  return [project?.designation, project?.department, project?.billingName, project?.addressWithPincode]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join("\n");
}

/** Our GST No. printed on the bill: the project's own for billing, or else the requisition form's. */
export function billGstNumber(project?: Partial<FinancialProjectSummary>) {
  return project?.billGstNumber?.trim() || project?.gstNumber?.trim() || "";
}

/** Always with paise, as on the client's bill format. */
export function formatAmount(value: number) {
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value || 0);
}

export function formatRupees(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value || 0);
}

export function formatQty(value: number) {
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(value || 0);
}
