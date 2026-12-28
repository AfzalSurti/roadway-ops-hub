import { round2 } from "./bill-calc.js";

/** Money typed as text on a project or its requisition form, as a number. */
export function moneyOf(value?: string | null) {
  const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, "") || "0");
  return Number.isFinite(parsed) ? round2(parsed) : 0;
}

/**
 * The cost and the excess amount are kept on the project (Admin) and on its requisition form (Accounts and HOD).
 * Saving either one goes through these, so both always hold the same figure.
 */
export function costOnBoth(cost: number, gstAmount?: string) {
  const gst = gstAmount?.trim() ? moneyOf(gstAmount) : round2(cost * 0.18);
  const amounts = { cost: cost.toFixed(2), gst: gst.toFixed(2), total: round2(cost + gst).toFixed(2) };
  return {
    project: { woAmount: amounts.cost, woGstAmount: amounts.gst, woTotalAmount: amounts.total },
    form: { amountOfWorkOrder: amounts.cost, gstAmount: amounts.gst, totalAmount: amounts.total }
  };
}

export function excessOnProject(excess: number) {
  const gst = round2(excess * 0.18);
  return { excessAmount: excess.toFixed(2), excessGstAmount: gst.toFixed(2), excessTotalAmount: round2(excess + gst).toFixed(2) };
}
