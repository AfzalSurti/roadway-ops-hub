import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarRange, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { PageWrapper } from "@/components/PageWrapper";
import { ProjectFilterBar, useProjectFilters } from "@/components/ProjectBrowser";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { formatRupees } from "@/lib/detailed-bill";
import type { SalesPlanRow } from "@/lib/domain";

const MONTHS = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];
const twoDigits = (year: number) => String(year).slice(2);
/** The financial year a date is in, by the year it starts in: Dec 2026 is in 2026-27. */
const yearOf = (date: Date) => (date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1);
const sum = (values: number[]) => Math.round(values.reduce((s, v) => s + v, 0) * 100) / 100;

/** A row's totals with the plan as typed: Total for the year, and Due = cost - sale up to date - this year's total. */
function totalsOf(row: SalesPlanRow, planned: number[]) {
  const total = sum(planned);
  return { total, due: Math.round((row.projectCost - row.uptoDateSale - total) * 100) / 100 };
}

/** Sales plan for a financial year: what each project has billed so far comes from its bills; only the months' plan is typed. */
export default function AccountsFinancialPlanning() {
  const queryClient = useQueryClient();
  const [year, setYear] = useState(() => yearOf(new Date()));
  /** Months being typed, by project; saved with Save Plan. */
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["sales-plan", year],
    queryFn: () => api.getSalesPlan(year)
  });

  const plannedOf = (row: SalesPlanRow) => drafts[row.projectId]?.map((v) => Number(v) || 0) ?? row.planned;
  const filters = useProjectFilters(rows, (row) => row.projectNumber, (row) => `${row.projectNumber} ${row.clientName}`);
  const shown = filters.filtered;
  const changed = rows.filter((row) => drafts[row.projectId] && plannedOf(row).some((v, i) => v !== row.planned[i]));

  const saveMutation = useMutation({
    mutationFn: async () => {
      for (const row of changed) await api.saveSalesPlan(row.projectId, year, plannedOf(row));
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sales-plan", year] });
      setDrafts({});
      toast.success("Plan saved");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save the plan")
  });

  const setMonth = (row: SalesPlanRow, month: number, value: string) =>
    setDrafts((prev) => {
      const months = prev[row.projectId] ?? row.planned.map((v) => (v ? String(v) : ""));
      return { ...prev, [row.projectId]: months.map((v, i) => (i === month ? value : v)) };
    });

  const label = `${year}-${twoDigits(year + 1)}`;
  const grand = shown.reduce(
    (acc, row) => {
      const { total, due } = totalsOf(row, plannedOf(row));
      return {
        cost: acc.cost + row.projectCost,
        upto: acc.upto + row.uptoDateSale,
        months: acc.months.map((v, i) => v + plannedOf(row)[i]),
        total: acc.total + total,
        due: acc.due + due
      };
    },
    { cost: 0, upto: 0, months: Array<number>(12).fill(0), total: 0, due: 0 }
  );

  return (
    <PageWrapper>
      <div className="page-header">
        <h1 className="page-title inline-flex items-center gap-2">
          <CalendarRange className="h-6 w-6" /> Financial Planning
        </h1>
        <p className="page-subtitle">
          Sales plan for a year. Project cost and the sale up to date come from each project's bills — only type each month's plan.
        </p>
      </div>

      <div className="glass-panel p-4 mb-6 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium space-y-1">
          <span className="block">Financial year</span>
          <select
            value={year}
            onChange={(e) => {
              if (changed.length && !window.confirm("Leave without saving the plan you typed?")) return;
              setDrafts({});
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
          Amounts are without GST. Under each month is what was actually billed in it.
        </p>
        <Button className="gap-1.5" disabled={!changed.length || saveMutation.isPending} onClick={() => saveMutation.mutate()}>
          {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Plan{changed.length ? ` (${changed.length})` : ""}
        </Button>
      </div>

      <ProjectFilterBar filters={filters} total={rows.length} placeholder="Search project number or client..." />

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
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-sm min-w-[2100px]">
              <thead>
                <tr className="bg-secondary/30 text-muted-foreground text-xs">
                  <th className="p-2 text-left font-medium">Sr. No.</th>
                  <th className="p-2 text-left font-medium">Project No.</th>
                  <th className="p-2 text-left font-medium">Client Name</th>
                  <th className="p-2 text-right font-medium">Project Cost (Fees)</th>
                  <th className="p-2 text-right font-medium">Upto Date Sale (31.03.{twoDigits(year)})</th>
                  <th className="p-2 text-right font-medium">Due</th>
                  <th className="p-2 text-right font-medium">Total ({label})</th>
                  {MONTHS.map((month, i) => (
                    <th key={month} className="p-2 text-right font-medium w-28">
                      {month}-{twoDigits(i < 9 ? year : year + 1)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((row, index) => {
                  const planned = plannedOf(row);
                  const { total, due } = totalsOf(row, planned);
                  return (
                    <tr key={row.projectId} className="border-t border-border/20 align-top">
                      <td className="p-2">{index + 1}</td>
                      <td className="p-2 whitespace-nowrap">{row.projectNumber}</td>
                      <td className="p-2 min-w-[12rem]">{row.clientName || "—"}</td>
                      <td className="p-2 text-right tabular-nums">{formatRupees(row.projectCost)}</td>
                      <td className="p-2 text-right tabular-nums">{formatRupees(row.uptoDateSale)}</td>
                      <td className={`p-2 text-right tabular-nums font-medium ${due < 0 ? "text-destructive" : ""}`}>
                        {formatRupees(due)}
                      </td>
                      <td className="p-2 text-right tabular-nums font-medium">{formatRupees(total)}</td>
                      {MONTHS.map((month, i) => (
                        <td key={month} className="p-1">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={`${month} plan, ${row.projectNumber}`}
                            className="w-28 px-2 py-1 rounded-lg bg-secondary/50 border border-border/50 text-right tabular-nums"
                            value={drafts[row.projectId]?.[i] ?? (row.planned[i] ? String(row.planned[i]) : "")}
                            onChange={(e) => setMonth(row, i, e.target.value)}
                          />
                          {row.billed[i] ? (
                            <span className="block text-right text-xs text-muted-foreground">Billed {formatRupees(row.billed[i])}</span>
                          ) : null}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border/50 bg-secondary/30 font-semibold">
                  <td className="p-2" colSpan={3}>
                    TOTAL ({shown.length} projects)
                  </td>
                  <td className="p-2 text-right tabular-nums">{formatRupees(grand.cost)}</td>
                  <td className="p-2 text-right tabular-nums">{formatRupees(grand.upto)}</td>
                  <td className="p-2 text-right tabular-nums">{formatRupees(grand.due)}</td>
                  <td className="p-2 text-right tabular-nums">{formatRupees(grand.total)}</td>
                  {grand.months.map((value, i) => (
                    <td key={i} className="p-2 text-right tabular-nums">
                      {formatRupees(value)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </PageWrapper>
  );
}
