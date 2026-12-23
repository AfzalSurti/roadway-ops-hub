import { detailedBillRepository, type BillingItemInput } from "../repositories/detailed-bill.repository.js";
import { projectBillingRepository } from "../repositories/project-billing.repository.js";
import { projectRepository } from "../repositories/project.repository.js";
import { escalationAmount, gstOn, itemAmount, percentageAmount, round2, tdsOn } from "../utils/bill-calc.js";
import { badRequest, notFound } from "../utils/errors.js";

type ContractInput = {
  type: "HEAD_WISE" | "PERCENTAGE";
  gstMode: "CGST_SGST" | "IGST";
  percentage: number;
  openingAmount: number;
  tdsPercent: number;
  items: BillingItemInput[];
};

type DetailedBillInput = {
  date?: string | null;
  raBillNo: string;
  billNo: string;
  month: string;
  contractorCost: number;
  gstMode: "CGST_SGST" | "IGST";
  escalationPercent: number;
  escalationPrevious: number;
  escalationNote: string;
  lines: Array<{ itemId: string; qty: number }>;
};

type DetailedEntry = Awaited<ReturnType<typeof detailedBillRepository.listDetailed>>[number];

/** Quantities keep 3 decimals — surveys are billed by km (e.g. 37.959). */
const round3 = (value: number) => Math.round(value * 1000) / 1000;

function billedQty(entries: DetailedEntry[], itemId: string) {
  return round3(
    entries.flatMap((e) => e.lines).reduce((sum, line) => (line.itemId === itemId ? sum + line.qty : sum), 0)
  );
}

/**
 * Works out what a bill claims from the project's setup. `previous` is every earlier bill. The browser
 * sends only quantities (or the contractor's cost) — never amounts — so a bill always follows the setup.
 */
async function calculateClaim(projectId: string, payload: DetailedBillInput, previous: DetailedEntry[]) {
  const contract = await detailedBillRepository.findContract(projectId);
  if (!contract) throw badRequest("Fill in the Bill Setup for this project first.");

  let basic: number;
  let escalation = { escalationPercent: 0, escalationPrevious: 0, escalationNote: "" };
  let lines: Array<{ itemId: string; name: string; qty: number; amount: number }> = [];

  if (contract.type === "PERCENTAGE") {
    const before = round2(contract.openingAmount + previous.reduce((sum, e) => sum + e.basicAmountClaimed, 0));
    basic = round2(percentageAmount(payload.contractorCost, contract.percentage) - before);
    if (basic <= 0) {
      throw badRequest(
        `Nothing to bill — ${contract.percentage}% of this cost is not more than the ₹${before} already billed. Enter the contractor's total cost up to this bill, not only this month's.`
      );
    }
  } else {
    if (new Set(payload.lines.map((l) => l.itemId)).size !== payload.lines.length) {
      throw badRequest("The same item is on this bill twice.");
    }
    const items = new Map(contract.items.map((item) => [item.id, item]));
    lines = payload.lines
      .filter((line) => line.qty > 0)
      .map((line) => {
        const item = items.get(line.itemId);
        if (!item) throw badRequest("An item on this bill is no longer in the Bill Setup — reopen the bill and try again.");
        const qty = round3(line.qty);
        const left = round3(item.contractQty - item.openingQty - billedQty(previous, item.id));
        if (qty > left) throw badRequest(`${item.description}: only ${left} left in the contract, but ${qty} entered.`);
        return { itemId: item.id, name: item.name, qty, amount: itemAmount(item.rate, qty) };
      });
    if (lines.length === 0) throw badRequest("Enter a quantity for at least one item.");
    const totalCost = lines.reduce((sum, line) => sum + line.amount, 0);
    const { escalationPercent, escalationPrevious, escalationNote } = payload;
    escalation = { escalationPercent, escalationPrevious, escalationNote };
    // GST and TDS are charged on the grand total, escalation included.
    basic = round2(totalCost + escalationAmount(totalCost, escalationPercent));
  }

  const { gst, total } = gstOn(basic, payload.gstMode);
  return {
    lines,
    fields: {
      basicAmountClaimed: basic,
      gstAmount: gst,
      totalAmount: total,
      tds: tdsOn(basic, contract.tdsPercent),
      contractorCost: contract.type === "PERCENTAGE" ? payload.contractorCost : 0,
      gstMode: payload.gstMode,
      ...escalation
    }
  };
}

function headerFields(payload: DetailedBillInput) {
  return {
    date: payload.date ? new Date(`${payload.date.slice(0, 10)}T12:00:00.000Z`) : null,
    raBillNo: payload.raBillNo,
    billNo: payload.billNo,
    month: payload.month
  };
}

export const detailedBillService = {
  getContract(projectId: string) {
    return detailedBillRepository.findContract(projectId);
  },

  /** Once bills exist, anything they were worked out from (type, %, GST, billed items' rates) is fixed. */
  async saveContract(projectId: string, payload: ContractInput) {
    if (!(await projectRepository.findById(projectId))) throw notFound("Project not found");
    const [existing, bills] = await Promise.all([
      detailedBillRepository.findContract(projectId),
      detailedBillRepository.listDetailed(projectId)
    ]);

    if (existing && bills.length > 0) {
      const fixed = ["type", "gstMode", "percentage", "openingAmount"] as const;
      if (fixed.some((key) => existing[key] !== payload[key])) {
        throw badRequest("Bills are already made with this setup, so the bill type, %, GST and opening amount can't change.");
      }
    }
    if (payload.type === "PERCENTAGE" && payload.percentage <= 0) throw badRequest("Enter the % of the contractor's cost.");

    const items = payload.type === "HEAD_WISE" ? payload.items : [];
    if (payload.type === "HEAD_WISE" && items.length === 0) throw badRequest("Add at least one item.");

    const current = new Map((existing?.items ?? []).map((item) => [item.id, item]));
    for (const item of items) {
      const saved = item.id ? current.get(item.id) : undefined;
      if (item.id && !saved) throw badRequest(`${item.description} was changed by someone else — reopen the setup.`);
      const billed = saved ? billedQty(bills, saved.id) : 0;
      if (saved && billed > 0 && (saved.head !== item.head || saved.rate !== item.rate || saved.openingQty !== item.openingQty)) {
        throw badRequest(`${item.description} is already billed, so its rate can't change. Add a new row for the new rate.`);
      }
      if (round3(item.openingQty + billed) > item.contractQty) {
        throw badRequest(`${item.description}: the contract quantity is less than what is already billed.`);
      }
    }
    const keptIds = new Set(items.map((item) => item.id));
    const lost = [...current.values()].find((item) => !keptIds.has(item.id) && billedQty(bills, item.id) > 0);
    if (lost) throw badRequest(`${lost.description} is already billed, so it can't be removed.`);

    const { items: _items, ...data } = payload;
    return detailedBillRepository.saveContract(projectId, data, items);
  },

  async createBill(projectId: string, payload: DetailedBillInput) {
    const previous = await detailedBillRepository.listDetailed(projectId);
    const { lines, fields } = await calculateClaim(projectId, payload, previous);
    const toReceive = round2(fields.totalAmount - fields.tds);
    return projectBillingRepository.create({
      projectId,
      ...headerFields(payload),
      ...fields,
      amountToReceive: toReceive,
      amountHold: toReceive,
      isDetailed: true,
      sortOrder: await projectBillingRepository.nextSortOrder(projectId),
      lines: { create: lines }
    });
  },

  async updateBill(id: string, payload: DetailedBillInput) {
    const entry = await projectBillingRepository.findById(id);
    if (!entry || !entry.isDetailed) throw notFound("Bill not found");
    if (entry.basicAmountPassed > 0 || entry.chequeAmount > 0) {
      throw badRequest("The client has already passed or paid this bill, so its details can't change.");
    }
    const bills = await detailedBillRepository.listDetailed(entry.projectId);
    if (bills[bills.length - 1]?.id !== id) {
      throw badRequest("Only the latest bill can be changed — later bills are worked out on top of this one.");
    }
    const { lines, fields } = await calculateClaim(entry.projectId, payload, bills.slice(0, -1));
    // A bill that has cess keeps it at 1% of its new total.
    const cess = entry.cess > 0 ? round2(fields.totalAmount * 0.01) : 0;
    const toReceive = round2(fields.totalAmount - fields.tds - cess - entry.sdRetention - entry.gstDeduction);
    return projectBillingRepository.update(id, {
      ...headerFields(payload),
      ...fields,
      cess,
      amountToReceive: toReceive,
      amountHold: toReceive,
      lines: { deleteMany: {}, create: lines }
    });
  }
};
