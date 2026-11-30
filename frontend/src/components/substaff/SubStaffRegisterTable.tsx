import { useMemo, useState, type SyntheticEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { SubStaffAssignment, SubStaffProjectPeriod } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { ProjectPeriodDialog } from "@/components/substaff/ProjectPeriodDialog";

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value || 0);
}

/** dd-mm-yyyy, like the client's register. */
function fmtDate(value: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return `${String(d.getUTCDate()).padStart(2, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${d.getUTCFullYear()}`;
}

/** "YYYY-MM" for <input type="month">. */
function toMonthInput(value: string | null) {
  return value ? value.slice(0, 7) : "";
}

function toDateInput(value: string | null) {
  return value ? value.slice(0, 10) : "";
}

/** Same continuous-month convention the server uses: (end - start) in days / 365 x 12. */
function billedMonths(entry: SubStaffAssignment) {
  if (!entry.startDate || !entry.lastBilledDate) return null;
  const days = (new Date(entry.lastBilledDate).getTime() - new Date(entry.startDate).getTime()) / 86_400_000;
  return Math.max(0, (days / 365) * 12);
}

function mostCommon(values: string[]) {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

const cellInput =
  "bg-transparent border border-transparent hover:border-border/50 focus:border-border focus:bg-secondary/40 rounded px-1 py-0.5 text-[11px] tabular-nums";

/**
 * The staff register laid out like the client's Excel sheet — every period, billing and MM column on
 * one screen. Last Billed Month / Date and Used MM are editable right in the table; when the list is
 * filtered to one project, a bar on top updates Last Billed Month / Date for all its staff at once.
 * Clicking a row (outside the editable cells) still opens the full edit form.
 */
export function SubStaffRegisterTable({
  entries,
  projectFilter,
  onOpenEdit,
  onOpenStaff,
  onOpenProject
}: {
  entries: SubStaffAssignment[];
  /** The page's Project filter — when it names one project, the project-wide billing bar is shown. */
  projectFilter: string;
  onOpenEdit: (entry: SubStaffAssignment) => void;
  onOpenStaff: (staffName: string) => void;
  onOpenProject: (siteName: string) => void;
}) {
  const queryClient = useQueryClient();

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["sub-staff-assignments"] }),
      queryClient.invalidateQueries({ queryKey: ["sub-staff-plan"] }),
      queryClient.invalidateQueries({ queryKey: ["sub-staff-project-periods"] }),
      queryClient.invalidateQueries({ queryKey: ["sub-staff-project-profile"] }),
      queryClient.invalidateQueries({ queryKey: ["sub-staff-profile"] })
    ]);

  const rowMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<SubStaffAssignment> }) => api.updateSubStaffAssignment(id, patch),
    onSuccess: invalidate,
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save")
  });

  // ---- Project-wide billing bar ----
  const projectRows = useMemo(() => {
    const q = projectFilter.trim().toLowerCase();
    if (!q) return [];
    const exact = entries.filter((e) => e.siteName.trim().toLowerCase() === q);
    if (exact.length) return exact;
    // A partial filter that still lands on exactly one project counts too.
    const sites = new Set(entries.map((e) => e.siteName.trim().toLowerCase()));
    return sites.size === 1 ? entries : [];
  }, [entries, projectFilter]);
  const projectName = projectRows[0]?.siteName ?? "";

  const [billMonth, setBillMonth] = useState("");
  const [billDate, setBillDate] = useState("");
  const [barProject, setBarProject] = useState("");
  if (projectName !== barProject) {
    // New project picked — prefill with what most of its staff currently have.
    setBarProject(projectName);
    setBillMonth(mostCommon(projectRows.map((r) => toMonthInput(r.lastBilledMonth))));
    setBillDate(mostCommon(projectRows.map((r) => toDateInput(r.lastBilledDate))));
  }

  const bulkMutation = useMutation({
    mutationFn: () =>
      api.updateSubStaffProjectPeriod({
        siteName: projectName,
        lastBilledMonth: billMonth ? `${billMonth}-01` : null,
        lastBilledDate: billDate || null
      }),
    onSuccess: async (r) => {
      toast.success(`Last billed month/date updated for ${r.updatedCount} staff record(s) on ${projectName}`);
      await invalidate();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not update")
  });

  const [editingPeriod, setEditingPeriod] = useState<SubStaffProjectPeriod | null>(null);
  const { data: periods = [] } = useQuery({
    queryKey: ["sub-staff-project-periods"],
    queryFn: () => api.getSubStaffProjectPeriods(),
    enabled: Boolean(projectName)
  });
  const projectPeriod = periods.find((p) => p.siteName.trim().toLowerCase() === projectName.trim().toLowerCase());

  const totals = entries.reduce(
    (t, e) => ({
      mmConstruction: t.mmConstruction + e.mmConstruction,
      mmDlp: t.mmDlp + e.mmDlp,
      mmEot: t.mmEot + e.mmEot,
      totalMm: t.totalMm + e.totalMm,
      usedMm: t.usedMm + e.usedMm
    }),
    { mmConstruction: 0, mmDlp: 0, mmEot: 0, totalMm: 0, usedMm: 0 }
  );

  const stop = (e: SyntheticEvent) => e.stopPropagation();

  return (
    <div className="space-y-3">
      {projectName ? (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 flex flex-wrap items-end gap-3">
          <div className="text-sm">
            <p className="font-semibold">{projectName}</p>
            <p className="text-[11px] text-muted-foreground">
              Update billing for all {projectRows.length} staff record(s) shown on this project at once
            </p>
          </div>
          <label className="text-[11px] text-muted-foreground">
            Last Billed Month
            <input
              type="month"
              value={billMonth}
              onChange={(e) => setBillMonth(e.target.value)}
              className="block mt-0.5 px-2 py-1.5 rounded-lg bg-secondary/50 border border-border/50 text-xs text-foreground"
            />
          </label>
          <label className="text-[11px] text-muted-foreground">
            Last Billed Date
            <input
              type="date"
              value={billDate}
              onChange={(e) => {
                setBillDate(e.target.value);
                if (e.target.value) setBillMonth(e.target.value.slice(0, 7)); // month follows the date
              }}
              className="block mt-0.5 px-2 py-1.5 rounded-lg bg-secondary/50 border border-border/50 text-xs text-foreground"
            />
          </label>
          <Button size="sm" disabled={bulkMutation.isPending} onClick={() => bulkMutation.mutate()} className="gap-1.5">
            {bulkMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Apply to all {projectRows.length}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={!projectPeriod}
            onClick={() => projectPeriod && setEditingPeriod(projectPeriod)}
          >
            <CalendarClock className="h-4 w-4" /> Project Period / EOT
          </Button>
          <p className="basis-full text-[11px] text-muted-foreground">
            The last billed date moves the project's billed months, phase and remaining months, so Planning recalculates
            suggested days from it. Balance MM = Total MM − Used MM, so update Used MM per person in the table below if it
            changed too.
          </p>
        </div>
      ) : null}

      <div className="overflow-auto max-h-[70vh] rounded-xl border border-border/40">
        <table className="w-full text-[11px] min-w-[1900px]">
          <thead className="sticky top-0 z-10 bg-background">
            <tr className="bg-secondary/40 text-muted-foreground">
              <th className="p-1.5 text-left font-medium sticky left-0 bg-secondary z-20">Staff Name</th>
              <th className="p-1.5 text-left font-medium">Designation</th>
              <th className="p-1.5 text-left font-medium">Client</th>
              <th className="p-1.5 text-left font-medium">Project No.</th>
              <th className="p-1.5 text-right font-medium">Rate</th>
              <th className="p-1.5 text-left font-medium">Co-Ordinator</th>
              <th className="p-1.5 text-right font-medium">Constr. Period (Months)</th>
              <th className="p-1.5 text-right font-medium">DLP (Months)</th>
              <th className="p-1.5 text-right font-medium">EOT (Months)</th>
              <th className="p-1.5 text-right font-medium">Total Period</th>
              <th className="p-1.5 text-left font-medium">Commencement Date</th>
              <th className="p-1.5 text-left font-medium bg-primary/10">Last Billed Month ✎</th>
              <th className="p-1.5 text-left font-medium bg-primary/10">Last Billed Date ✎</th>
              <th className="p-1.5 text-right font-medium">Billed Months</th>
              <th className="p-1.5 text-right font-medium">MM (Constr.)</th>
              <th className="p-1.5 text-right font-medium">MM (DLP)</th>
              <th className="p-1.5 text-right font-medium">MM (EOT)</th>
              <th className="p-1.5 text-right font-medium">Total MM</th>
              <th className="p-1.5 text-right font-medium bg-primary/10">Used MM ✎</th>
              <th className="p-1.5 text-right font-medium">Balance MM</th>
              <th className="p-1.5 text-left font-medium">End Date</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => {
              const billed = billedMonths(e);
              const balance = e.totalMm - e.usedMm;
              return (
                <tr
                  key={e.id}
                  className="border-t border-border/20 hover:bg-secondary/20 cursor-pointer whitespace-nowrap"
                  onClick={() => onOpenEdit(e)}
                >
                  <td className="p-1.5 font-medium sticky left-0 bg-background">
                    <button
                      type="button"
                      className="underline underline-offset-2 hover:text-primary"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onOpenStaff(e.staffName);
                      }}
                    >
                      {e.staffName}
                    </button>
                  </td>
                  <td className="p-1.5">{e.designation || "—"}</td>
                  <td className="p-1.5">
                    {e.siteName ? (
                      <button
                        type="button"
                        className="underline underline-offset-2 hover:text-primary"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onOpenProject(e.siteName);
                        }}
                      >
                        {e.siteName}
                      </button>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="p-1.5">{e.projectNumber || "—"}</td>
                  <td className="p-1.5 text-right tabular-nums">{money(e.rate)}</td>
                  <td className="p-1.5">{e.coOrdinator || "—"}</td>
                  <td className="p-1.5 text-right tabular-nums">{e.constructionPeriodMonths}</td>
                  <td className="p-1.5 text-right tabular-nums">{e.dlpMonths}</td>
                  <td className="p-1.5 text-right tabular-nums">
                    {e.eotMonths ? `${e.eotMonths} (${e.eotAppliesTo === "CONSTRUCTION" ? "C" : "D"})` : 0}
                  </td>
                  <td className="p-1.5 text-right tabular-nums">{e.totalPeriodMonths}</td>
                  <td className="p-1.5 tabular-nums">{fmtDate(e.startDate)}</td>
                  <td className="p-1 bg-primary/5" onClick={stop}>
                    <input
                      type="month"
                      defaultValue={toMonthInput(e.lastBilledMonth)}
                      key={`${e.id}-m-${e.lastBilledMonth}`}
                      className={`${cellInput} w-[110px]`}
                      onBlur={(ev) => {
                        const v = ev.target.value;
                        if (v !== toMonthInput(e.lastBilledMonth)) {
                          rowMutation.mutate({ id: e.id, patch: { lastBilledMonth: v ? `${v}-01` : null } });
                        }
                      }}
                    />
                  </td>
                  <td className="p-1 bg-primary/5" onClick={stop}>
                    <input
                      type="date"
                      defaultValue={toDateInput(e.lastBilledDate)}
                      key={`${e.id}-d-${e.lastBilledDate}`}
                      className={`${cellInput} w-[118px]`}
                      onBlur={(ev) => {
                        const v = ev.target.value;
                        if (v === toDateInput(e.lastBilledDate)) return;
                        const patch: Partial<SubStaffAssignment> = { lastBilledDate: v || null };
                        // Keep Last Billed Month in step with the date, like the register.
                        if (v && v.slice(0, 7) !== toMonthInput(e.lastBilledMonth)) patch.lastBilledMonth = `${v.slice(0, 7)}-01`;
                        rowMutation.mutate({ id: e.id, patch });
                      }}
                    />
                  </td>
                  <td className="p-1.5 text-right tabular-nums text-muted-foreground">
                    {billed === null ? "—" : billed.toFixed(2)}
                  </td>
                  <td className="p-1.5 text-right tabular-nums">{e.mmConstruction}</td>
                  <td className="p-1.5 text-right tabular-nums">{e.mmDlp}</td>
                  <td className="p-1.5 text-right tabular-nums">{e.mmEot}</td>
                  <td className="p-1.5 text-right tabular-nums">{e.totalMm}</td>
                  <td className="p-1 text-right bg-primary/5" onClick={stop}>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      defaultValue={e.usedMm}
                      key={`${e.id}-u-${e.usedMm}`}
                      className={`${cellInput} w-16 text-right`}
                      onBlur={(ev) => {
                        const v = Number(ev.target.value) || 0;
                        if (v !== e.usedMm) rowMutation.mutate({ id: e.id, patch: { usedMm: v } });
                      }}
                    />
                  </td>
                  <td className={`p-1.5 text-right tabular-nums font-semibold ${balance < 0 ? "text-destructive" : ""}`}>
                    {balance.toFixed(2)}
                  </td>
                  <td className="p-1.5 tabular-nums">{fmtDate(e.endDate)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 bg-secondary font-semibold">
            <tr className="border-t border-border/40 whitespace-nowrap">
              <td className="p-1.5 sticky left-0 bg-secondary">Total ({entries.length})</td>
              <td colSpan={13} />
              <td className="p-1.5 text-right tabular-nums">{totals.mmConstruction.toFixed(2)}</td>
              <td className="p-1.5 text-right tabular-nums">{totals.mmDlp.toFixed(2)}</td>
              <td className="p-1.5 text-right tabular-nums">{totals.mmEot.toFixed(2)}</td>
              <td className="p-1.5 text-right tabular-nums">{totals.totalMm.toFixed(2)}</td>
              <td className="p-1.5 text-right tabular-nums">{totals.usedMm.toFixed(2)}</td>
              <td className="p-1.5 text-right tabular-nums">{(totals.totalMm - totals.usedMm).toFixed(2)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">
        ✎ columns are editable right here (saved when you leave the cell). Click anywhere else on a row for the full record.
      </p>

      <ProjectPeriodDialog period={editingPeriod} onClose={() => setEditingPeriod(null)} />
    </div>
  );
}
