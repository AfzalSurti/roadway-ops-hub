/**
 * The arithmetic of an RA bill, kept free of database code so it can be tested on its own against the
 * client's real bills. toFixed(4) first removes floating-point dust (e.g. 1.005 stored as 1.00499...)
 * that would otherwise round the wrong way.
 */
const clean = (value: number) => Number(value.toFixed(4));

export function round2(value: number) {
  return Math.round(clean(value * 100)) / 100;
}

/** One item's amount: rate x quantity, in whole rupees as on the client's bills. */
export function itemAmount(rate: number, qty: number) {
  return Math.round(clean(rate * qty));
}

/** The fee earned up to a bill on the contractor's total cost: cost x %. */
export function percentageAmount(contractorCost: number, percentage: number) {
  return round2((contractorCost * percentage) / 100);
}

/** Escalation as per contract on a bill's total cost. */
export function escalationAmount(totalCost: number, percent: number) {
  return round2((totalCost * percent) / 100);
}

/** 18% GST — as two halves of 9%, each in whole rupees, or as one IGST figure. The total is in whole rupees. */
export function gstOn(basic: number, mode: "CGST_SGST" | "IGST") {
  const gst = mode === "IGST" ? round2(basic * 0.18) : Math.round(clean(basic * 0.09)) * 2;
  return { gst, total: Math.round(clean(basic + gst)) };
}

/** TDS on the amount before GST, rounded up to the next 10 rupees as on the client's bills. */
export function tdsOn(basic: number, percent: number) {
  return Math.ceil(clean((basic * percent) / 1000)) * 10;
}
