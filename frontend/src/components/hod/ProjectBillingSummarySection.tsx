import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { api } from "@/lib/api";
import type { ProjectBillingEntry, ProjectBillingSummaryRow } from "@/lib/domain";
import { BillFormFields, billFormFromEntry } from "@/components/billing/BillFormFields";
import { ProjectFilterBar, useProjectFilters } from "@/components/ProjectBrowser";
import { Landmark, Loader2 } from "lucide-react";

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value || 0);
}

function formatDate(value: string | null) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

/** Sticky left columns: they stay in view while the figures slide. Widths are fixed so the offsets line up. */
const STICKY = ["sticky left-0 w-32 min-w-32", "sticky left-32 w-72 min-w-72"];
const HEADINGS = ["Bills Created", "Bills Passed", "Bills Remaining", "Total Claimed", "Total Amount", "Received", "Remaining Amount"];

/** Per-project billing register summary — bills created/passed/remaining and totals, click to drill in. */
export function ProjectBillingSummarySection({
  onSelectProject
}: {
  /** When provided, clicking a project row navigates away instead of opening the read-only drill-down popup. */
  onSelectProject?: (projectId: string) => void;
} = {}) {
  const [openProject, setOpenProject] = useState<ProjectBillingSummaryRow | null>(null);
  const [openBill, setOpenBill] = useState<ProjectBillingEntry | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["hod-project-billing-summary"],
    queryFn: () => api.getProjectBillingSummary(),
    staleTime: 2 * 60 * 1000
  });

  const { data: entries = [], isLoading: loadingEntries } = useQuery({
    queryKey: ["hod-project-billing-entries", openProject?.projectId],
    queryFn: () => api.getProjectBillingEntries(openProject!.projectId),
    enabled: Boolean(openProject)
  });

  const rows = data?.rows ?? [];
  const filters = useProjectFilters(
    rows,
    (row) => row.projectNumber ?? "",
    (row) => `${row.projectNumber ?? ""} ${row.projectName}`
  );
  const shown = filters.filtered;
  // The total is of the projects shown, so it follows the filters.
  const grandTotal = shown.reduce(
    (acc, row) => ({
      billsCount: acc.billsCount + row.billsCount,
      billsPassedCount: acc.billsPassedCount + row.billsPassedCount,
      billsRemainingCount: acc.billsRemainingCount + row.billsRemainingCount,
      basicAmountClaimed: acc.basicAmountClaimed + row.basicAmountClaimed,
      totalAmount: acc.totalAmount + row.totalAmount,
      chequeAmount: acc.chequeAmount + row.chequeAmount,
      remainingAmount: acc.remainingAmount + row.remainingAmount
    }),
    { billsCount: 0, billsPassedCount: 0, billsRemainingCount: 0, basicAmountClaimed: 0, totalAmount: 0, chequeAmount: 0, remainingAmount: 0 }
  );

  return (
    <div className="glass-panel p-5 mb-6">
      <div className="mb-4">
        <h2 className="text-lg font-semibold inline-flex items-center gap-2">
          <Landmark className="h-5 w-5" /> Project Billing
        </h2>
        <p className="text-sm text-muted-foreground mt-0.5">
          Bills raised per project from Accounts — click a project to see its individual bills.
        </p>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-4">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading billing summary...
        </p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center">No bills recorded yet.</p>
      ) : (
        <>
          <ProjectFilterBar filters={filters} total={rows.length} placeholder="Search project number or name..." />
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No projects match these filters.</p>
          ) : (
          // Its own height, so the header stays on top, Project No. and Name on the left and the Total at the bottom while it scrolls.
          <div className="overflow-auto max-h-[calc(100vh-12rem)] rounded-xl border border-border/40">
            <table className="w-full text-sm min-w-[1100px] border-separate border-spacing-0">
              <thead className="sticky top-0 z-20">
                <tr className="text-muted-foreground">
                  <th className={`${STICKY[0]} z-30 bg-card border-b border-border/40 p-3 text-left font-medium`}>Project No.</th>
                  <th className={`${STICKY[1]} z-30 bg-card border-b border-r border-border/40 p-3 text-left font-medium`}>
                    Project Name
                  </th>
                  {HEADINGS.map((heading) => (
                    <th key={heading} className="bg-card border-b border-border/40 p-3 text-right font-medium">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <tr
                    key={row.projectId}
                    className="hover:[&>td]:bg-secondary cursor-pointer"
                    onClick={() => (onSelectProject ? onSelectProject(row.projectId) : setOpenProject(row))}
                  >
                    <td className={`${STICKY[0]} z-10 bg-card border-t border-border/20 p-3 font-mono text-xs`}>{row.projectNumber || "—"}</td>
                    <td className={`${STICKY[1]} z-10 bg-card border-t border-r border-border/20 p-3`}>{row.projectName}</td>
                    <td className="border-t border-border/20 p-3 text-right tabular-nums">{row.billsCount}</td>
                    <td className="border-t border-border/20 p-3 text-right tabular-nums text-emerald-600">{row.billsPassedCount}</td>
                    <td className="border-t border-border/20 p-3 text-right tabular-nums text-amber-600">{row.billsRemainingCount}</td>
                    <td className="border-t border-border/20 p-3 text-right tabular-nums">{money(row.basicAmountClaimed)}</td>
                    <td className="border-t border-border/20 p-3 text-right tabular-nums">{money(row.totalAmount)}</td>
                    <td className="border-t border-border/20 p-3 text-right tabular-nums">{money(row.chequeAmount)}</td>
                    <td className="border-t border-border/20 p-3 text-right tabular-nums">{money(row.remainingAmount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 z-20">
                <tr className="font-semibold">
                  <td className="sticky left-0 z-30 bg-card border-t-2 border-r border-border/50 p-3 whitespace-nowrap" colSpan={2}>
                    Total ({shown.length} projects)
                  </td>
                  {[
                    grandTotal.billsCount,
                    grandTotal.billsPassedCount,
                    grandTotal.billsRemainingCount,
                    money(grandTotal.basicAmountClaimed),
                    money(grandTotal.totalAmount),
                    money(grandTotal.chequeAmount),
                    money(grandTotal.remainingAmount)
                  ].map((value, i) => (
                    <td key={HEADINGS[i]} className="bg-card border-t-2 border-border/50 p-3 text-right tabular-nums">
                      {value}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
          )}
        </>
      )}

      <Dialog open={Boolean(openProject)} onOpenChange={(open) => !open && setOpenProject(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{openProject?.projectName}</DialogTitle>
            <DialogDescription>
              {openProject?.projectNumber} — all bills for this project (read-only). Click one for full details.
            </DialogDescription>
          </DialogHeader>
          {loadingEntries ? (
            <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-4">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading bills...
            </p>
          ) : entries.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">No bills for this project.</p>
          ) : (
            <div className="space-y-2">
              {entries.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setOpenBill(entry)}
                  className="w-full text-left rounded-xl border border-border/40 bg-secondary/20 hover:bg-secondary/30 transition-colors p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {entry.raBillNo || entry.billNo || "Bill"}
                      {entry.month ? ` — ${entry.month}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {formatDate(entry.date)} · Claimed {money(entry.basicAmountClaimed)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <p className="text-sm font-semibold">{money(entry.totalAmount)}</p>
                      <p className="text-[11px] text-muted-foreground">Total Amount</p>
                    </div>
                    <Badge variant={entry.chequeAmount > 0 ? "default" : "secondary"}>
                      {entry.chequeAmount > 0 ? "Passed" : "Remaining"}
                    </Badge>
                  </div>
                </button>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(openBill)} onOpenChange={(open) => !open && setOpenBill(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Bill Details</DialogTitle>
            <DialogDescription>Read-only — ask Accounts to make changes.</DialogDescription>
          </DialogHeader>
          {openBill ? <BillFormFields value={billFormFromEntry(openBill)} onChange={() => undefined} readOnly /> : null}
          <div className="flex justify-end">
            <Button variant="ghost" onClick={() => setOpenBill(null)}>
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
