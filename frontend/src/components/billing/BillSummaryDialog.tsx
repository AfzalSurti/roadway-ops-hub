import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight, Download, FileSpreadsheet, Pencil } from "lucide-react";
import { toast } from "sonner";
import { BillTotalRow, BillTotals } from "@/components/billing/BillTotals";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { BillingContract, FinancialProjectSummary, ProjectBillingEntry } from "@/lib/domain";
import {
  buildBillSummary,
  buildPercentageSummary,
  earlierBills,
  escalationRows,
  formatQty,
  formatRupees,
  type BillFigures
} from "@/lib/detailed-bill";
import { downloadDetailedBillPdf } from "@/lib/detailed-bill-pdf";

const COLUMNS: Array<[keyof BillFigures, string]> = [
  ["contract", "As per Contract"],
  ["previous", "Till Last Bill"],
  ["current", "This Bill"],
  ["cumulative", "Cumulative"],
  ["balance", "Balance"]
];

function AmountCells({ figures }: { figures: Partial<BillFigures> }) {
  return (
    <>
      {COLUMNS.map(([key]) => (
        <td key={key} className="p-2.5 text-right tabular-nums">
          {figures[key] === undefined ? "" : formatRupees(figures[key])}
        </td>
      ))}
    </>
  );
}

/** A bill as the client's summary sheet shows it: one total per head, opening to each person or item. */
export function BillSummaryDialog({
  entry,
  contract,
  entries,
  project,
  onClose,
  onEdit
}: {
  entry: ProjectBillingEntry;
  contract: BillingContract;
  entries: ProjectBillingEntry[];
  project?: FinancialProjectSummary;
  onClose: () => void;
  onEdit: () => void;
}) {
  const previous = earlierBills(entries, entry);
  const { heads, total } = buildBillSummary(contract, previous, entry.lines);
  const escalation = escalationRows(total, entry);
  const percentage = buildPercentageSummary(contract, previous, entry.contractorCost);
  // Remuneration starts open, so Key and Sub-Professional staff are seen straight away.
  const [openHeads, setOpenHeads] = useState<string[]>(["I"]);

  const isLatest = entries.every((e) => !e.isDetailed || e.sortOrder <= entry.sortOrder);
  const isSettled = entry.basicAmountPassed > 0 || entry.chequeAmount > 0;
  const lockedReason = !isLatest
    ? "Only the latest bill can be changed"
    : isSettled
      ? "The client has already passed or paid this bill"
      : undefined;

  const downloadExcel = async () => {
    try {
      // Loaded only when needed: the Excel library is large and most visits never use it.
      const { downloadDetailedBillExcel } = await import("@/lib/detailed-bill-excel");
      downloadDetailedBillExcel({ entry, contract, previous, project });
    } catch {
      toast.error("Could not make the Excel file. Refresh the page and try again.");
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{entry.raBillNo || entry.billNo || "RA Bill"} — Summary</DialogTitle>
          <DialogDescription>
            {entry.month || "No billing period entered"}
            {contract.type === "HEAD_WISE" ? " · click a head to see each person or item" : ""}
          </DialogDescription>
        </DialogHeader>

        {contract.type === "HEAD_WISE" ? (
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-sm min-w-[960px]">
              <thead>
                <tr className="bg-secondary/30 text-muted-foreground">
                  <th className="p-2.5 text-left font-medium w-12">S.No.</th>
                  <th className="p-2.5 text-left font-medium">Description</th>
                  {COLUMNS.map(([key, label]) => (
                    <th key={key} className="p-2.5 text-right font-medium">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heads.map((head) => {
                  const isOpen = openHeads.includes(head.no);
                  const Chevron = isOpen ? ChevronDown : ChevronRight;
                  return (
                    <Fragment key={head.no}>
                      <tr className="border-t border-border/30 font-medium">
                        <td className="p-2.5">{head.no}.</td>
                        <td className="p-2.5">
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            className="inline-flex items-center gap-1 text-left hover:text-primary"
                            onClick={() =>
                              setOpenHeads((prev) => (isOpen ? prev.filter((no) => no !== head.no) : [...prev, head.no]))
                            }
                          >
                            <Chevron className="h-4 w-4 shrink-0" />
                            {head.title}
                          </button>
                        </td>
                        <AmountCells figures={head.amount} />
                      </tr>
                      {isOpen
                        ? head.groups.map((group) => (
                            <Fragment key={group.label}>
                              {head.groups.length > 1 ? (
                                <tr className="border-t border-border/10 bg-secondary/20 text-xs font-semibold">
                                  <td />
                                  <td className="p-2 pl-8">{group.label}</td>
                                  <AmountCells figures={group.amount} />
                                </tr>
                              ) : null}
                              {group.items.map(({ item, name, qty, amount }) => (
                                <tr key={item.id} className="border-t border-border/10 text-xs">
                                  <td />
                                  <td className="p-2 pl-10">
                                    {item.description}
                                    <span className="block text-muted-foreground">
                                      {name ? `${name} · ` : ""}Rate {formatRupees(item.rate)}
                                    </span>
                                  </td>
                                  {COLUMNS.map(([key]) => (
                                    <td key={key} className="p-2 text-right tabular-nums">
                                      {formatRupees(amount[key])}
                                      <span className="block text-muted-foreground">
                                        {formatQty(qty[key])} {group.unit}
                                      </span>
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </Fragment>
                          ))
                        : null}
                    </Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border/50 bg-secondary/30 font-semibold">
                  <td />
                  <td className="p-2.5">Total Cost (without GST)</td>
                  <AmountCells figures={total} />
                </tr>
                {escalation ? (
                  <>
                    <tr className="border-t border-border/30">
                      <td />
                      <td className="p-2.5">{escalation.escalation.label}</td>
                      <AmountCells figures={escalation.escalation.amount} />
                    </tr>
                    <tr className="border-t border-border/30 bg-secondary/30 font-semibold">
                      <td />
                      <td className="p-2.5">{escalation.grandTotal.label}</td>
                      <AmountCells figures={escalation.grandTotal.amount} />
                    </tr>
                  </>
                ) : null}
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="rounded-xl border border-border/40 p-4 text-sm space-y-1">
            <BillTotalRow label="Contractor's total cost up to this bill" value={percentage.contractorCost} />
            <BillTotalRow label={`Charges (${contract.percentage}%)`} value={percentage.fee} />
            <BillTotalRow label="Less: amount up to previous RA bill" value={percentage.previous} />
          </div>
        )}

        <BillTotals contract={contract} basic={entry.basicAmountClaimed} gstMode={entry.gstMode ?? contract.gstMode} />

        <DialogFooter className="items-center gap-2">
          {lockedReason ? <p className="text-xs text-muted-foreground mr-auto">{lockedReason}.</p> : null}
          <Button variant="outline" className="gap-1.5" disabled={Boolean(lockedReason)} onClick={onEdit}>
            <Pencil className="h-4 w-4" /> Edit Bill
          </Button>
          <Button variant="outline" className="gap-1.5" onClick={() => void downloadExcel()}>
            <FileSpreadsheet className="h-4 w-4" /> Download Excel
          </Button>
          <Button className="gap-1.5" onClick={() => downloadDetailedBillPdf({ entry, contract, previous, project })}>
            <Download className="h-4 w-4" /> Download PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
