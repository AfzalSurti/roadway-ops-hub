import { useMemo, type SyntheticEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, UserCog } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { SubStaffAssignment } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { ProjectBillingBar } from "@/components/substaff/ProjectBillingBar";
import { invalidateSubStaffViews, isOpenSlotName, toDateInput, toMonthInput } from "@/lib/sub-staff-ui";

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

/** Same continuous-month convention the server uses: (end - start) in days / 365 x 12. */
function billedMonths(entry: SubStaffAssignment) {
  if (!entry.startDate || !entry.lastBilledDate) return null;
  const days = (new Date(entry.lastBilledDate).getTime() - new Date(entry.startDate).getTime()) / 86_400_000;
  return Math.max(0, (days / 365) * 12);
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
  onReplace,
  canReplace,
  onOpenStaff,
  onOpenProject
}: {
  entries: SubStaffAssignment[];
  /** The page's Project filter — when it names one project, the project-wide billing bar is shown. */
  projectFilter: string;
  onOpenEdit: (entry: SubStaffAssignment) => void;
  onReplace: (entry: SubStaffAssignment) => void;
  canReplace: (entry: SubStaffAssignment) => boolean;
  onOpenStaff: (staffName: string) => void;
  onOpenProject: (siteName: string) => void;
}) {
  const queryClient = useQueryClient();

  const invalidate = () => invalidateSubStaffViews(queryClient);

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


  const totals = entries.reduce(
    (t, e) => ({
      mmConstruction: t.mmConstruction + e.mmConstruction,
      mmDlp: t.mmDlp + e.mmDlp,
      mmEotConstruction: t.mmEotConstruction + (e.mmEotConstruction || 0),
      mmEotDlp: t.mmEotDlp + (e.mmEotDlp || 0),
      totalMm: t.totalMm + e.totalMm,
      usedMm: t.usedMm + e.usedMm
    }),
    { mmConstruction: 0, mmDlp: 0, mmEotConstruction: 0, mmEotDlp: 0, totalMm: 0, usedMm: 0 }
  );

  // Counted from the rows on screen, so every page filter (client, status, staff, designation, project)
  // changes these too. "TO BE NAME" rows are vacancies, not people.
  const distinct = (values: string[]) => new Set(values.map((v) => v.trim().toLowerCase()).filter(Boolean)).size;
  const named = entries.filter((e) => !isOpenSlotName(e.staffName));
  const mm = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
  const balanceMm = totals.totalMm - totals.usedMm;
  const stats: Array<{ label: string; value: string; tone?: string }> = [
    { label: "Records", value: money(entries.length) },
    { label: "Staff", value: money(distinct(named.map((e) => e.staffName))) },
    { label: "Projects", value: money(distinct(entries.map((e) => e.siteName))) },
    { label: "To be named", value: money(entries.length - named.length), tone: "text-amber-700 dark:text-amber-400" },
    { label: "Total MM", value: mm(totals.totalMm) },
    { label: "Used MM", value: mm(totals.usedMm) },
    { label: "Balance MM", value: mm(balanceMm), tone: balanceMm < 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-400" }
  ];

  const stop = (e: SyntheticEvent) => e.stopPropagation();

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-border/40 bg-secondary/20 px-3 py-2.5">
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className={`text-xl font-semibold tabular-nums ${s.tone ?? ""}`}>{s.value}</p>
          </div>
        ))}
      </div>
      {projectName ? <ProjectBillingBar projectName={projectName} rows={projectRows} /> : null}

      <div className="overflow-auto max-h-[70vh] rounded-xl border border-border/40">
        <table className="w-full text-[11px] min-w-[2180px]">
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
              <th className="p-1.5 text-right font-medium">MM (EOT – Constr.)</th>
              <th className="p-1.5 text-right font-medium">MM (EOT – DLP)</th>
              <th className="p-1.5 text-right font-medium">Total MM</th>
              <th className="p-1.5 text-right font-medium bg-primary/10">Used MM ✎</th>
              <th className="p-1.5 text-right font-medium">Balance MM</th>
              <th className="p-1.5 text-left font-medium">End Date</th>
              <th className="p-1.5 text-left font-medium sticky right-0 bg-secondary z-20">Actions</th>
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
                  <td className="p-1.5 text-right tabular-nums">{e.mmEotConstruction || 0}</td>
                  <td className="p-1.5 text-right tabular-nums">{e.mmEotDlp || 0}</td>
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
                  <td className="p-1.5 sticky right-0 bg-background border-l border-border/40" onClick={stop}>
                    <div className="flex gap-1.5">
                      <Button type="button" size="sm" variant="outline" className="gap-1 h-7 text-xs" onClick={() => onOpenEdit(e)}>
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      {canReplace(e) ? (
                        <Button type="button" size="sm" variant="outline" className="gap-1 h-7 text-xs" onClick={() => onReplace(e)}>
                          <UserCog className="h-3.5 w-3.5" />
                          Replace
                        </Button>
                      ) : null}
                    </div>
                  </td>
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
              <td className="p-1.5 text-right tabular-nums">{totals.mmEotConstruction.toFixed(2)}</td>
              <td className="p-1.5 text-right tabular-nums">{totals.mmEotDlp.toFixed(2)}</td>
              <td className="p-1.5 text-right tabular-nums">{totals.totalMm.toFixed(2)}</td>
              <td className="p-1.5 text-right tabular-nums">{totals.usedMm.toFixed(2)}</td>
              <td className="p-1.5 text-right tabular-nums">{(totals.totalMm - totals.usedMm).toFixed(2)}</td>
              <td />
              <td className="sticky right-0 bg-secondary" />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">
        ✎ columns are editable right here (saved when you leave the cell). Use Edit for the full record, or Replace when someone else takes over.
      </p>

    </div>
  );
}
