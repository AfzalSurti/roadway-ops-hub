import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { BillTotalRow, BillTotals } from "@/components/billing/BillTotals";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import type { BillingContract, ProjectBillingEntry } from "@/lib/domain";
import {
  buildBillSummary,
  buildPercentageSummary,
  earlierBills,
  ESCALATION_OPTIONS,
  escalationRows,
  formatQty,
  formatRupees,
  itemAmount,
  nextBillDefaults
} from "@/lib/detailed-bill";

const inputClass = "w-full px-3 py-2 rounded-xl bg-secondary/50 border border-border/50 text-sm";
const emptyHeader = { date: "", raBillNo: "", billNo: "", month: "" };
const HEADER_FIELDS = [
  { key: "date", label: "Date", type: "date", placeholder: "" },
  { key: "raBillNo", label: "RA Bill No.", type: "text", placeholder: "e.g. RA-02" },
  { key: "billNo", label: "Bill No. (blank = proforma)", type: "text", placeholder: "" },
  { key: "month", label: "Billing Period", type: "text", placeholder: "e.g. August 2021" }
] as const;

/** Makes (or edits) an RA bill from the project's setup: only quantities are typed, amounts are worked out. */
export function DetailedBillDialog({
  open,
  onOpenChange,
  projectId,
  contract,
  entries,
  editing,
  onSaved
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  contract: BillingContract;
  entries: ProjectBillingEntry[];
  editing: ProjectBillingEntry | null;
  onSaved: () => Promise<unknown>;
}) {
  const previous = earlierBills(entries, editing);
  const [header, setHeader] = useState(emptyHeader);
  const [contractorCost, setContractorCost] = useState("");
  const [qtyByItem, setQtyByItem] = useState<Record<string, string>>({});
  const [gstMode, setGstMode] = useState(contract.gstMode);
  const [escalation, setEscalation] = useState({ percent: "0", previous: "", note: "" });

  useEffect(() => {
    if (!open) return;
    setHeader(
      editing
        ? { date: editing.date?.slice(0, 10) ?? "", raBillNo: editing.raBillNo, billNo: editing.billNo, month: editing.month }
        : emptyHeader
    );
    setContractorCost(editing?.contractorCost ? String(editing.contractorCost) : "");
    setQtyByItem(Object.fromEntries((editing?.lines ?? []).map((l) => [l.itemId, String(l.qty)])));
    const start = editing ?? nextBillDefaults(contract, previous);
    setGstMode(start.gstMode ?? contract.gstMode);
    setEscalation({
      percent: String(start.escalationPercent),
      previous: start.escalationPrevious ? String(start.escalationPrevious) : "",
      note: start.escalationNote
    });
    // Only when the dialog opens — a background refetch must not wipe what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const isPercentage = contract.type === "PERCENTAGE";
  const lines = contract.items.flatMap((item) => {
    const qty = Number(qtyByItem[item.id]) || 0;
    return qty > 0 ? [{ itemId: item.id, name: item.name, qty, amount: itemAmount(item.rate, qty) }] : [];
  });
  const summary = buildBillSummary(contract, previous, lines);
  const percentage = buildPercentageSummary(contract, previous, Number(contractorCost) || 0);
  const billEscalation = {
    escalationPercent: isPercentage ? 0 : Number(escalation.percent),
    escalationPrevious: isPercentage ? 0 : Number(escalation.previous) || 0,
    escalationNote: isPercentage ? "" : escalation.note.trim()
  };
  const extra = escalationRows(summary.total, billEscalation);
  const basic = isPercentage
    ? Math.max(0, percentage.current)
    : (extra?.grandTotal.amount.current ?? summary.total.current);
  const overBilled = summary.heads.some((h) => h.groups.some((g) => g.items.some((i) => i.qty.balance < 0)));

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        ...header,
        date: header.date || null,
        contractorCost: isPercentage ? Number(contractorCost) || 0 : 0,
        gstMode,
        ...billEscalation,
        lines: isPercentage ? [] : lines.map(({ itemId, qty }) => ({ itemId, qty }))
      };
      return editing ? api.updateDetailedBill(editing.id, payload) : api.createDetailedBill(projectId, payload);
    },
    onSuccess: async () => {
      await onSaved();
      toast.success(editing ? "Bill updated" : "RA bill made");
      onOpenChange(false);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save the bill")
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit RA Bill" : "Make RA Bill"}</DialogTitle>
          <DialogDescription>
            {isPercentage
              ? "Enter the contractor's total cost up to this bill. What was billed before is taken off."
              : "Enter only this bill's quantity for each person or item. Amounts are worked out from the Bill Setup."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          {HEADER_FIELDS.map(({ key, label, type, placeholder }) => (
            <label key={key} className="text-xs text-muted-foreground space-y-1">
              <span>{label}</span>
              <input
                type={type}
                placeholder={placeholder}
                className={inputClass}
                value={header[key]}
                onChange={(e) => setHeader((prev) => ({ ...prev, [key]: e.target.value }))}
              />
            </label>
          ))}
        </div>

        {isPercentage ? (
          <>
            <label className="block text-xs text-muted-foreground space-y-1 max-w-sm">
              <span>Contractor's total cost up to this bill (Rs)</span>
              <input
                type="number"
                min="0"
                step="any"
                className={inputClass}
                value={contractorCost}
                onChange={(e) => setContractorCost(e.target.value)}
              />
            </label>
            <div className="rounded-xl border border-border/40 p-4 text-sm space-y-1">
              <BillTotalRow label={`Charges (${contract.percentage}%)`} value={percentage.fee} />
              <BillTotalRow label="Less: amount up to previous bill" value={percentage.previous} />
            </div>
          </>
        ) : (
          summary.heads.map((head) => (
            <section key={head.no} className="rounded-xl border border-border/40 overflow-x-auto">
              <div className="flex justify-between gap-3 bg-secondary/30 px-3 py-2 text-sm font-semibold">
                <span>
                  {head.no}. {head.title}
                </span>
                <span className="tabular-nums">{formatRupees(head.amount.current)}</span>
              </div>
              {head.groups.map((group) => (
                <table key={group.label} className="w-full text-sm min-w-[760px]">
                  <thead>
                    <tr className="text-xs text-muted-foreground border-b border-border/20">
                      <th className="p-2 text-left font-medium">{head.groups.length > 1 ? group.label : "Description"}</th>
                      <th className="p-2 text-left font-medium w-48">Name</th>
                      <th className="p-2 text-right font-medium w-28">Rate</th>
                      <th className="p-2 text-right font-medium w-28">Left ({group.unit})</th>
                      <th className="p-2 text-right font-medium w-28">This bill</th>
                      <th className="p-2 text-right font-medium w-32">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.items.map(({ item, qty, amount }) => (
                      <tr key={item.id} className="border-b border-border/10 last:border-0">
                        <td className="p-2">{item.description}</td>
                        <td className="p-2 text-muted-foreground">{item.name || "—"}</td>
                        <td className="p-2 text-right tabular-nums">{formatRupees(item.rate)}</td>
                        <td className="p-2 text-right tabular-nums">{formatQty(qty.contract - qty.previous)}</td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={`This bill, ${item.description}`}
                            aria-invalid={qty.balance < 0}
                            title={qty.balance < 0 ? "More than is left in the contract" : undefined}
                            className={`${inputClass} text-right py-1 ${qty.balance < 0 ? "border-destructive" : ""}`}
                            value={qtyByItem[item.id] ?? ""}
                            onChange={(e) => setQtyByItem((prev) => ({ ...prev, [item.id]: e.target.value }))}
                          />
                        </td>
                        <td className="p-2 text-right tabular-nums">{formatRupees(amount.current)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
            </section>
          ))
        )}

        {isPercentage ? null : (
          <section className="rounded-xl border border-border/40 p-3 space-y-3">
            <h3 className="text-sm font-semibold">Escalation as per contract</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs text-muted-foreground space-y-1">
                <span>Escalation on this invoice's total cost</span>
                <select
                  className={inputClass}
                  value={escalation.percent}
                  onChange={(e) => setEscalation((prev) => ({ ...prev, percent: e.target.value }))}
                >
                  <option value="0">No escalation</option>
                  {ESCALATION_OPTIONS.map((percent) => (
                    <option key={percent} value={percent}>
                      {percent}%
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-muted-foreground space-y-1">
                <span>Escalation till last invoice (Rs)</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="0"
                  className={inputClass}
                  value={escalation.previous}
                  onChange={(e) => setEscalation((prev) => ({ ...prev, previous: e.target.value }))}
                />
              </label>
            </div>
            <label className="block text-xs text-muted-foreground space-y-1">
              <span>Description printed on the bill (blank = "Escalation @ % as per contract")</span>
              <textarea
                rows={2}
                maxLength={500}
                className={inputClass}
                value={escalation.note}
                onChange={(e) => setEscalation((prev) => ({ ...prev, note: e.target.value }))}
              />
            </label>
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[560px]">
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th />
                    <th className="p-2 text-right font-medium">Till last invoice</th>
                    <th className="p-2 text-right font-medium">This invoice</th>
                    <th className="p-2 text-right font-medium">Cumulative</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { label: "Total Cost", amount: summary.total },
                    ...(extra ? [{ ...extra.escalation, label: "Escalation" }, extra.grandTotal] : [])
                  ].map(({ label, amount }) => (
                    <tr key={label} className="border-t border-border/20">
                      <td className="p-2">{label}</td>
                      {[amount.previous, amount.current, amount.cumulative].map((value, i) => (
                        <td key={i} className="p-2 text-right tabular-nums">
                          {formatRupees(value ?? 0)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <label className="block text-xs text-muted-foreground space-y-1 sm:ml-auto sm:w-96">
          <span>GST on this bill</span>
          <select
            className={inputClass}
            value={gstMode}
            onChange={(e) => setGstMode(e.target.value as BillingContract["gstMode"])}
          >
            <option value="CGST_SGST">CGST @ 9% + SGST @ 9% (within state)</option>
            <option value="IGST">IGST @ 18% (out of state)</option>
          </select>
        </label>
        <BillTotals contract={contract} basic={basic} gstMode={gstMode} />

        <DialogFooter className="items-center gap-2">
          {overBilled ? (
            <p className="text-xs text-destructive mr-auto">Some quantities are more than the contract has left.</p>
          ) : null}
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            className="gap-1.5"
            disabled={saveMutation.isPending || basic <= 0 || overBilled}
            onClick={() => saveMutation.mutate()}
          >
            {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Save Bill
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
