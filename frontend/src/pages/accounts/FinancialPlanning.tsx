import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarRange, Loader2, Pencil, Save } from "lucide-react";
import { toast } from "sonner";
import { PageWrapper } from "@/components/PageWrapper";
import { ProjectFilterBar, useProjectFilters } from "@/components/ProjectBrowser";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { formatRupees } from "@/lib/detailed-bill";
import type { SalesPlanRow } from "@/lib/domain";

const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
const twoDigits = (year: number) => String(year).slice(2);
/** The financial year a date is in, by the year it starts in: Dec 2026 is in 2026-27. */
const yearOf = (date: Date) => (date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1);
const sum = (values: number[]) => Math.round(values.reduce((s, v) => s + v, 0) * 100) / 100;
const monthLabel = (year: number, i: number) => `${MONTHS[i]}-${twoDigits(i < 9 ? year : year + 1)}`;

/**
 * A row's totals as typed: Total Project Cost = initial cost + excess, Total for the year, and
 * Due = total project cost - sale up to date - this year's total. A negative Due means EOT (extension of time).
 */
function totalsOf(cost: number, excess: number, upto: number, planned: number[]) {
  const total = sum(planned);
  const totalCost = Math.round((cost + excess) * 100) / 100;
  return { totalCost, total, due: Math.round((totalCost - upto - total) * 100) / 100 };
}

/** The sale up to date as typed: blank goes back to the bills. */
const uptoFromText = (row: SalesPlanRow, text: string) => (text.trim() === "" ? row.uptoDateSaleFromBills : Number(text) || 0);

/** What to send for a typed cost, excess and sale up to date: only what changed. Blank sale up to date = the bills again. */
function changedFigures(
  row: SalesPlanRow,
  costText: string | undefined,
  excessText: string | undefined,
  uptoText: string | undefined
) {
  const out: { projectCost?: number; excessAmount?: number; uptoDateSale?: number | null } = {};
  if (costText !== undefined && (Number(costText) || 0) !== row.projectCost) out.projectCost = Number(costText) || 0;
  if (excessText !== undefined && (Number(excessText) || 0) !== row.excessAmount) out.excessAmount = Number(excessText) || 0;
  if (uptoText !== undefined) {
    const typedBefore = row.uptoDateSale !== row.uptoDateSaleFromBills;
    if (uptoText.trim() === "") {
      if (typedBefore) out.uptoDateSale = null;
    } else if ((Number(uptoText) || 0) !== row.uptoDateSale) out.uptoDateSale = Number(uptoText) || 0;
  }
  return out;
}

function formatDate(value: string | null) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

/** Sticky left columns: they stay in view while the months slide. Widths are fixed so the offsets line up. */
const STICKY = ["sticky left-0 w-12 min-w-12", "sticky left-12 w-36 min-w-36", "sticky left-48 w-56 min-w-56"];

/** Sales plan for a financial year: project cost, sale up to date and each month's plan are typed; Due follows. */
export default function AccountsFinancialPlanning() {
  const queryClient = useQueryClient();
  const [year, setYear] = useState(() => yearOf(new Date()));
  /** Months being typed, by project; saved with Save Plan. */
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  /** Initial project cost, excess amount and sale up to date being typed, by project; saved with Save Plan. */
  const [figures, setFigures] = useState<Record<string, { cost?: string; excess?: string; upto?: string }>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);

  // Drag the table sideways with the mouse to slide through the months.
  const scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; left: number } | null>(null);
  const dragged = useRef(false);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["sales-plan", year],
    queryFn: () => api.getSalesPlan(year)
  });

  const plannedOf = (row: SalesPlanRow) => drafts[row.projectId]?.map((v) => Number(v) || 0) ?? row.planned;
  const costOf = (row: SalesPlanRow) => {
    const text = figures[row.projectId]?.cost;
    return text === undefined ? row.projectCost : Number(text) || 0;
  };
  const excessOf = (row: SalesPlanRow) => {
    const text = figures[row.projectId]?.excess;
    return text === undefined ? row.excessAmount : Number(text) || 0;
  };
  const uptoOf = (row: SalesPlanRow) => {
    const text = figures[row.projectId]?.upto;
    return text === undefined ? row.uptoDateSale : uptoFromText(row, text);
  };
  const figuresOf = (row: SalesPlanRow) =>
    changedFigures(row, figures[row.projectId]?.cost, figures[row.projectId]?.excess, figures[row.projectId]?.upto);
  const setFigure = (row: SalesPlanRow, key: "cost" | "excess" | "upto", value: string) =>
    setFigures((prev) => ({ ...prev, [row.projectId]: { ...prev[row.projectId], [key]: value } }));
  const filters = useProjectFilters(
    rows,
    (row) => row.projectNumber,
    (row) => `${row.projectNumber} ${row.clientName} ${row.projectName ?? ""}`
  );
  const shown = filters.filtered;
  const changed = rows.filter(
    (row) =>
      (drafts[row.projectId] && plannedOf(row).some((v, i) => v !== row.planned[i])) || Object.keys(figuresOf(row)).length > 0
  );
  const openRow = rows.find((row) => row.projectId === openId) ?? null;
  const editRow = rows.find((row) => row.projectId === editId) ?? null;

  const saveMutation = useMutation({
    mutationFn: async () => {
      for (const row of changed) await api.saveSalesPlan(row.projectId, year, plannedOf(row), figuresOf(row));
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries(); // Billing and Projects show the client, cost and excess amount too.
      setDrafts({});
      setFigures({});
      toast.success("Plan saved");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save the plan")
  });

  const setMonth = (row: SalesPlanRow, month: number, value: string) =>
    setDrafts((prev) => {
      const months = prev[row.projectId] ?? row.planned.map((v) => (v ? String(v) : ""));
      return { ...prev, [row.projectId]: months.map((v, i) => (i === month ? value : v)) };
    });

  /** After the Edit form saves a project, its figures and months come from the server again. */
  const onEdited = async (projectId: string) => {
    const without = <T,>(prev: Record<string, T>) => {
      const next = { ...prev };
      delete next[projectId];
      return next;
    };
    setDrafts(without);
    setFigures(without);
    await queryClient.invalidateQueries();
  };

  const label = `${year}-${twoDigits(year + 1)}`;
  const grand = shown.reduce(
    (acc, row) => {
      const { totalCost, total, due } = totalsOf(costOf(row), excessOf(row), uptoOf(row), plannedOf(row));
      return {
        cost: acc.cost + costOf(row),
        excess: acc.excess + excessOf(row),
        totalCost: acc.totalCost + totalCost,
        upto: acc.upto + uptoOf(row),
        months: acc.months.map((v, i) => v + plannedOf(row)[i]),
        total: acc.total + total,
        // A negative Due is EOT: it counts as 0 in the total.
        due: acc.due + Math.max(due, 0)
      };
    },
    { cost: 0, excess: 0, totalCost: 0, upto: 0, months: Array<number>(12).fill(0), total: 0, due: 0 }
  );

  return (
    <PageWrapper>
      <div className="page-header">
        <h1 className="page-title inline-flex items-center gap-2">
          <CalendarRange className="h-6 w-6" /> Financial Planning
        </h1>
        <p className="page-subtitle">
          Sales plan for a year. Type the initial project cost, any excess amount, the sale up to date and each month's plan — Due
          works out as you type.
        </p>
      </div>

      <div className="mb-6 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
        <span className="font-semibold text-destructive">Negative Due = EOT (Extension of Time).</span> Add the Excess Amount for
        that project — Total Project Cost = Initial Project Cost + Excess Amount. A negative Due counts as 0 in the TOTAL.
      </div>

      <div className="glass-panel p-4 mb-6 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium space-y-1">
          <span className="block">Financial year</span>
          <select
            value={year}
            onChange={(e) => {
              if (changed.length && !window.confirm("Leave without saving the plan you typed?")) return;
              setDrafts({});
              setFigures({});
              setYear(Number(e.target.value));
            }}
            className="px-4 py-2.5 rounded-xl bg-secondary/50 border border-border/50"
          >
            {[-1, 0, 1, 2].map((offset) => {
              const value = yearOf(new Date()) + offset;
              return (
                <option key={value} value={value}>
                  {value}-{twoDigits(value + 1)}
                </option>
              );
            })}
          </select>
        </label>
        <p className="text-xs text-muted-foreground mr-auto">
          Amounts are without GST. Upto Date Sale starts from the bills; type over it to change it, clear it to go back to the
          bills. Click a project to see all its details; drag the table sideways to slide through the months.
        </p>
        <Button className="gap-1.5" disabled={!changed.length || saveMutation.isPending} onClick={() => saveMutation.mutate()}>
          {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Plan{changed.length ? ` (${changed.length})` : ""}
        </Button>
      </div>

      <ProjectFilterBar filters={filters} total={rows.length} placeholder="Search project number, name or client..." />

      <div className="glass-panel p-4">
        {isLoading ? (
          <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-6">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading projects...
          </p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">No projects with a project number yet.</p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">No projects match these filters.</p>
        ) : (
          // Its own height, so the sideways scrollbar is always on screen, not below the last project.
          <div
            ref={scroller}
            className="overflow-auto max-h-[calc(100vh-12rem)] rounded-xl border border-border/40 cursor-grab active:cursor-grabbing"
            onMouseDown={(e) => {
              if (e.button !== 0 || (e.target as HTMLElement).closest("input,button,a,select")) return;
              e.preventDefault();
              drag.current = { x: e.clientX, left: scroller.current?.scrollLeft ?? 0 };
              dragged.current = false;
            }}
            onMouseMove={(e) => {
              if (!drag.current || !scroller.current) return;
              const dx = e.clientX - drag.current.x;
              if (Math.abs(dx) > 5) dragged.current = true;
              if (dragged.current) scroller.current.scrollLeft = drag.current.left - dx;
            }}
            onMouseUp={() => (drag.current = null)}
            onMouseLeave={() => (drag.current = null)}
          >
            <table className="w-full text-sm min-w-[2500px] border-separate border-spacing-0">
              <thead className="sticky top-0 z-20">
                <tr className="text-muted-foreground text-xs">
                  <th className={`${STICKY[0]} z-30 bg-card p-2 text-left font-medium`}>Sr. No.</th>
                  <th className={`${STICKY[1]} z-30 bg-card p-2 text-left font-medium`}>Project No.</th>
                  <th className={`${STICKY[2]} z-30 bg-card p-2 text-left font-medium border-r border-border/40`}>Client Name</th>
                  <th className="bg-card p-2 text-right font-medium">Initial Project Cost</th>
                  <th className="bg-card p-2 text-right font-medium">Excess Amount</th>
                  <th className="bg-card p-2 text-right font-medium">Total Project Cost</th>
                  <th className="bg-card p-2 text-right font-medium">Upto Date Sale (31.03.{twoDigits(year)})</th>
                  <th className="bg-card p-2 text-right font-medium">Due</th>
                  <th className="bg-card p-2 text-right font-medium">Total ({label})</th>
                  {MONTHS.map((month, i) => (
                    <th key={month} className="bg-card p-2 text-right font-medium w-28">
                      {monthLabel(year, i)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((row, index) => {
                  const planned = plannedOf(row);
                  const cost = costOf(row);
                  const excess = excessOf(row);
                  const upto = uptoOf(row);
                  const { totalCost, total, due } = totalsOf(cost, excess, upto, planned);
                  return (
                    <tr
                      key={row.projectId}
                      className="align-top hover:[&>td]:bg-secondary cursor-pointer"
                      onClick={(e) => {
                        if (dragged.current || (e.target as HTMLElement).closest("input,button")) return;
                        setOpenId(row.projectId);
                      }}
                    >
                      <td className={`${STICKY[0]} z-10 bg-card border-t border-border/20 p-2`}>{index + 1}</td>
                      <td className={`${STICKY[1]} z-10 bg-card border-t border-border/20 p-2 whitespace-nowrap`}>
                        <span className="inline-flex items-center gap-1">
                          <span className="font-medium text-primary underline-offset-2 hover:underline">{row.projectNumber}</span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label={`Edit ${row.projectNumber}`}
                            title="Edit client, cost and plan"
                            onClick={() => setEditId(row.projectId)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        </span>
                      </td>
                      <td className={`${STICKY[2]} z-10 bg-card border-t border-r border-border/20 p-2`}>
                        <span className="block">{row.clientName || "—"}</span>
                        {row.projectName ? <span className="block text-xs text-muted-foreground truncate">{row.projectName}</span> : null}
                      </td>
                      <td className="border-t border-border/20 p-1">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          aria-label={`Project cost, ${row.projectNumber}`}
                          className="w-36 px-2 py-1 rounded-lg bg-secondary/50 border border-border/50 text-right tabular-nums"
                          value={figures[row.projectId]?.cost ?? (row.projectCost ? String(row.projectCost) : "")}
                          onChange={(e) => setFigure(row, "cost", e.target.value)}
                        />
                        <span className="block text-right text-xs text-muted-foreground">{formatRupees(cost)}</span>
                      </td>
                      <td className="border-t border-border/20 p-1">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          aria-label={`Excess amount, ${row.projectNumber}`}
                          className="w-32 px-2 py-1 rounded-lg bg-secondary/50 border border-border/50 text-right tabular-nums"
                          value={figures[row.projectId]?.excess ?? String(row.excessAmount)}
                          onChange={(e) => setFigure(row, "excess", e.target.value)}
                        />
                        <span className="block text-right text-xs text-muted-foreground">{formatRupees(excess)}</span>
                      </td>
                      <td className="border-t border-border/20 p-2 text-right tabular-nums font-medium">{formatRupees(totalCost)}</td>
                      <td className="border-t border-border/20 p-1">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          aria-label={`Upto date sale, ${row.projectNumber}`}
                          title="Clear it to take the sale up to date from the bills again"
                          className="w-36 px-2 py-1 rounded-lg bg-secondary/50 border border-border/50 text-right tabular-nums"
                          value={figures[row.projectId]?.upto ?? (row.uptoDateSale ? String(row.uptoDateSale) : "")}
                          onChange={(e) => setFigure(row, "upto", e.target.value)}
                        />
                        <span className="block text-right text-xs text-muted-foreground">
                          {formatRupees(upto)}
                          {upto !== row.uptoDateSaleFromBills ? ` · bills ${formatRupees(row.uptoDateSaleFromBills)}` : ""}
                        </span>
                      </td>
                      <td className={`border-t border-border/20 p-2 text-right tabular-nums font-medium ${due < 0 ? "text-destructive" : ""}`}>
                        {formatRupees(due)}
                        {due < 0 ? (
                          <span className="block text-xs font-semibold" title="Extension of Time: add the Excess Amount">
                            EOT
                          </span>
                        ) : null}
                      </td>
                      <td className="border-t border-border/20 p-2 text-right tabular-nums font-medium">{formatRupees(total)}</td>
                      {MONTHS.map((month, i) => (
                        <td key={month} className="border-t border-border/20 p-1">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={`${month} plan, ${row.projectNumber}`}
                            className="w-28 px-2 py-1 rounded-lg bg-secondary/50 border border-border/50 text-right tabular-nums"
                            value={drafts[row.projectId]?.[i] ?? (row.planned[i] ? String(row.planned[i]) : "")}
                            onChange={(e) => setMonth(row, i, e.target.value)}
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="sticky bottom-0 z-20">
                <tr className="font-semibold">
                  <td className={`${STICKY[0]} z-30 bg-card border-t-2 border-border/50 p-2`} />
                  <td className="sticky left-12 z-30 bg-card border-t-2 border-border/50 p-2 whitespace-nowrap" colSpan={2}>
                    TOTAL ({shown.length} projects)
                  </td>
                  <td className="bg-card border-t-2 border-border/50 p-2 text-right tabular-nums">{formatRupees(grand.cost)}</td>
                  <td className="bg-card border-t-2 border-border/50 p-2 text-right tabular-nums">{formatRupees(grand.excess)}</td>
                  <td className="bg-card border-t-2 border-border/50 p-2 text-right tabular-nums">{formatRupees(grand.totalCost)}</td>
                  <td className="bg-card border-t-2 border-border/50 p-2 text-right tabular-nums">{formatRupees(grand.upto)}</td>
                  <td className="bg-card border-t-2 border-border/50 p-2 text-right tabular-nums">{formatRupees(grand.due)}</td>
                  <td className="bg-card border-t-2 border-border/50 p-2 text-right tabular-nums">{formatRupees(grand.total)}</td>
                  {grand.months.map((value, i) => (
                    <td key={i} className="bg-card border-t-2 border-border/50 p-2 text-right tabular-nums">
                      {formatRupees(value)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {openRow ? (
        <ProjectDetails
          row={openRow}
          year={year}
          cost={costOf(openRow)}
          excess={excessOf(openRow)}
          upto={uptoOf(openRow)}
          planned={plannedOf(openRow)}
          onClose={() => setOpenId(null)}
          onEdit={() => setEditId(openRow.projectId)}
        />
      ) : null}
      {editRow ? (
        <EditPlanDialog
          key={editRow.projectId}
          row={editRow}
          year={year}
          cost={costOf(editRow)}
          excess={excessOf(editRow)}
          upto={uptoOf(editRow)}
          planned={plannedOf(editRow)}
          onClose={() => setEditId(null)}
          onSaved={() => onEdited(editRow.projectId)}
        />
      ) : null}
    </PageWrapper>
  );
}

/** Everything about one project: its figures, the year month by month, and every bill. */
function ProjectDetails({
  row,
  year,
  cost,
  excess,
  upto,
  planned,
  onClose,
  onEdit
}: {
  row: SalesPlanRow;
  year: number;
  cost: number;
  excess: number;
  upto: number;
  planned: number[];
  onClose: () => void;
  onEdit: () => void;
}) {
  const { data: bills = [], isLoading } = useQuery({
    queryKey: ["billing-entries", row.projectId],
    queryFn: () => api.getProjectBillingEntries(row.projectId)
  });
  const { totalCost, total, due } = totalsOf(cost, excess, upto, planned);
  const billedTotal = sum(row.billed);
  const figures: Array<[string, number, boolean?]> = [
    ["Initial Project Cost", cost],
    ["Excess Amount", excess],
    ["Total Project Cost", totalCost],
    [`Upto Date Sale (31.03.${twoDigits(year)})`, upto],
    [`Plan ${year}-${twoDigits(year + 1)}`, total],
    [`Billed ${year}-${twoDigits(year + 1)}`, billedTotal],
    [due < 0 ? "Due (EOT)" : "Due", due, due < 0],
    ["Balance after billing", Math.round((totalCost - upto - billedTotal) * 100) / 100]
  ];

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full sm:max-w-4xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle>
            {row.projectNumber}
            {row.projectName ? ` — ${row.projectName}` : ""}
          </SheetTitle>
          <SheetDescription>Client: {row.clientName || "—"}</SheetDescription>
        </SheetHeader>

        <div className="mt-4 flex justify-end">
          <Button variant="outline" className="gap-1.5" onClick={onEdit}>
            <Pencil className="h-4 w-4" /> Edit client, cost and plan
          </Button>
        </div>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {figures.map(([name, value, negative]) => (
            <div key={name} className="rounded-xl border border-border/40 p-3">
              <p className="text-xs text-muted-foreground">{name}</p>
              <p className={`text-lg font-semibold tabular-nums ${negative ? "text-destructive" : ""}`}>{formatRupees(value)}</p>
            </div>
          ))}
        </div>

        <h3 className="mt-6 mb-2 font-semibold">Month by month</h3>
        <div className="overflow-x-auto rounded-xl border border-border/40">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-secondary/30 text-xs text-muted-foreground">
                <th className="p-2 text-left font-medium">Month</th>
                <th className="p-2 text-right font-medium">Plan</th>
                <th className="p-2 text-right font-medium">Billed</th>
                <th className="p-2 text-right font-medium">Difference</th>
              </tr>
            </thead>
            <tbody>
              {MONTHS.map((month, i) => {
                const difference = Math.round((row.billed[i] - planned[i]) * 100) / 100;
                return (
                  <tr key={month} className="border-t border-border/20">
                    <td className="p-2">{monthLabel(year, i)}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupees(planned[i])}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupees(row.billed[i])}</td>
                    <td className={`p-2 text-right tabular-nums ${difference < 0 ? "text-destructive" : ""}`}>{formatRupees(difference)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border/50 font-semibold">
                <td className="p-2">Total</td>
                <td className="p-2 text-right tabular-nums">{formatRupees(total)}</td>
                <td className="p-2 text-right tabular-nums">{formatRupees(billedTotal)}</td>
                <td className="p-2 text-right tabular-nums">{formatRupees(Math.round((billedTotal - total) * 100) / 100)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <h3 className="mt-6 mb-2 font-semibold">Bills ({bills.length})</h3>
        {isLoading ? (
          <p className="text-sm text-muted-foreground inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading bills...
          </p>
        ) : bills.length === 0 ? (
          <p className="text-sm text-muted-foreground">No bills for this project yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-sm min-w-[900px]">
              <thead>
                <tr className="bg-secondary/30 text-xs text-muted-foreground">
                  <th className="p-2 text-left font-medium">Date</th>
                  <th className="p-2 text-left font-medium">RA Bill No.</th>
                  <th className="p-2 text-left font-medium">Bill No.</th>
                  <th className="p-2 text-right font-medium">Claimed</th>
                  <th className="p-2 text-right font-medium">Passed</th>
                  <th className="p-2 text-right font-medium">Total (with GST)</th>
                  <th className="p-2 text-right font-medium">TDS</th>
                  <th className="p-2 text-right font-medium">1% Cess</th>
                  <th className="p-2 text-right font-medium">To Receive</th>
                  <th className="p-2 text-right font-medium">Chq. Amt</th>
                  <th className="p-2 text-right font-medium">Hold</th>
                </tr>
              </thead>
              <tbody>
                {bills.map((bill) => (
                  <tr key={bill.id} className="border-t border-border/20">
                    <td className="p-2 whitespace-nowrap">{formatDate(bill.date)}</td>
                    <td className="p-2">{bill.raBillNo || "—"}</td>
                    <td className="p-2">{bill.billNo || "—"}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupees(bill.basicAmountClaimed)}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupees(bill.basicAmountPassed)}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupees(bill.totalAmount)}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupees(bill.tds)}</td>
                    <td className="p-2 text-right tabular-nums">{bill.cess ? formatRupees(bill.cess) : "—"}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupees(bill.amountToReceive)}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupees(bill.chequeAmount)}</td>
                    <td className="p-2 text-right tabular-nums">{formatRupees(bill.amountHold)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Edit one project: its client and cost (kept on its requisition form) and this year's 12 months, saved together. */
function EditPlanDialog({
  row,
  year,
  cost,
  excess,
  upto,
  planned,
  onClose,
  onSaved
}: {
  row: SalesPlanRow;
  year: number;
  cost: number;
  excess: number;
  upto: number;
  planned: number[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [clientName, setClientName] = useState(row.clientName);
  const [projectCost, setProjectCost] = useState(cost ? String(cost) : "");
  const [excessText, setExcessText] = useState(String(excess));
  const [uptoText, setUptoText] = useState(upto ? String(upto) : "");
  const [months, setMonths] = useState(() => planned.map((v) => (v ? String(v) : "")));
  const amounts = months.map((v) => Number(v) || 0);
  const { totalCost, due } = totalsOf(Number(projectCost) || 0, Number(excessText) || 0, uptoFromText(row, uptoText), amounts);
  const label = `${year}-${twoDigits(year + 1)}`;

  const save = useMutation({
    mutationFn: () =>
      api.saveSalesPlan(row.projectId, year, amounts, {
        clientName: clientName.trim(),
        projectCost: Number(projectCost) || 0,
        excessAmount: Number(excessText) || 0,
        ...changedFigures(row, undefined, undefined, uptoText)
      }),
    onSuccess: async () => {
      await onSaved();
      toast.success(`${row.projectNumber} saved`);
      onClose();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save")
  });

  const inputClass = "w-full px-3 py-2 rounded-lg bg-secondary/50 border border-border/50";
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit {row.projectNumber}</DialogTitle>
          <DialogDescription>
            Client, initial project cost, excess amount and sale up to date (without GST), and the plan for {label}.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="text-sm font-medium space-y-1">
              <span className="block">Client Name</span>
              <input className={inputClass} value={clientName} onChange={(e) => setClientName(e.target.value)} />
            </label>
            <label className="text-sm font-medium space-y-1">
              <span className="block">Initial Project Cost</span>
              <input
                type="number"
                min="0"
                step="any"
                className={`${inputClass} text-right tabular-nums`}
                value={projectCost}
                onChange={(e) => setProjectCost(e.target.value)}
              />
            </label>
            <label className="text-sm font-medium space-y-1">
              <span className="block">Excess Amount</span>
              <input
                type="number"
                min="0"
                step="any"
                className={`${inputClass} text-right tabular-nums`}
                value={excessText}
                onChange={(e) => setExcessText(e.target.value)}
              />
            </label>
            <div className="text-sm font-medium space-y-1">
              <span className="block">Total Project Cost</span>
              <p className="px-3 py-2 text-right tabular-nums">{formatRupees(totalCost)}</p>
            </div>
            <label className="text-sm font-medium space-y-1">
              <span className="block">Upto Date Sale (31.03.{twoDigits(year)})</span>
              <input
                type="number"
                min="0"
                step="any"
                className={`${inputClass} text-right tabular-nums`}
                value={uptoText}
                onChange={(e) => setUptoText(e.target.value)}
              />
              <span className="block text-xs font-normal text-muted-foreground">
                From the bills: {formatRupees(row.uptoDateSaleFromBills)} — clear it to use the bills
              </span>
            </label>
            <div className="text-sm font-medium space-y-1">
              <span className="block">{due < 0 ? "Due (EOT — add the Excess Amount)" : "Due"}</span>
              <p className={`px-3 py-2 text-right tabular-nums ${due < 0 ? "text-destructive" : ""}`}>{formatRupees(due)}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {MONTHS.map((month, i) => (
              <label key={month} className="text-sm font-medium space-y-1">
                <span className="block">{monthLabel(year, i)}</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  className={`${inputClass} text-right tabular-nums`}
                  value={months[i]}
                  onChange={(e) => setMonths((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))}
                />
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="gap-1.5" disabled={save.isPending}>
              {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
