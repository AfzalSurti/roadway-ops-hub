import type { BillingContract } from "@/lib/domain";
import { billTotals, formatRupees, gstLines } from "@/lib/detailed-bill";

export function BillTotalRow({ label, value, bold = false }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${bold ? "font-semibold" : ""}`}>
      <span>{label}</span>
      <span className="tabular-nums">{formatRupees(value)}</span>
    </div>
  );
}

/** The foot of an RA bill: claim, GST, total, and TDS when the setup shows it. */
export function BillTotals({
  contract,
  basic,
  gstMode
}: {
  contract: BillingContract;
  basic: number;
  gstMode: BillingContract["gstMode"];
}) {
  const totals = billTotals(contract, basic, gstMode);
  return (
    <div className="rounded-xl border border-border/40 bg-secondary/20 p-4 text-sm space-y-1 sm:ml-auto sm:w-96">
      <BillTotalRow label="This bill (without GST)" value={totals.basic} />
      {gstLines(gstMode, totals.gst).map((line) => (
        <BillTotalRow key={line.label} label={line.label} value={line.amount} />
      ))}
      <BillTotalRow label="Total with GST" value={totals.total} bold />
      {totals.tds > 0 ? (
        <>
          <BillTotalRow label={`Less: TDS @ ${contract.tdsPercent}%`} value={totals.tds} />
          <BillTotalRow label="Net amount payable" value={totals.net} bold />
        </>
      ) : null}
    </div>
  );
}
