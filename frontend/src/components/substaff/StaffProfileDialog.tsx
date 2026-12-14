import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/api";
import type { SubStaffClientCategory } from "@/lib/domain";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChartContainer } from "@/components/ui/chart";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Download, Loader2, UserCheck } from "lucide-react";
import { downloadStaffDistributionReport, downloadStaffMonthlyPlanReport } from "@/lib/sub-staff-pdf";
import { buildMonthlyBreakdown, type MonthlyBreakdownMonth } from "@/lib/sub-staff-timeline";
import { SubStaffPlanTable } from "@/components/substaff/SubStaffPlanTable";
import { PlacementSuggestionsPanel } from "@/components/substaff/PlacementSuggestionsPanel";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value || 0);
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

const monthlyChartConfig = { totalDays: { label: "Planned Days", color: "hsl(220 60% 55%)" } };

function MonthTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: MonthlyBreakdownMonth }> }) {
  if (!active || !payload?.length) return null;
  const month = payload[0].payload;
  return (
    <div className="rounded-lg border border-border/50 bg-popover px-3 py-2 text-xs shadow-md max-w-[280px]">
      <p className="font-semibold mb-1">
        {month.label} — {month.totalDays.toFixed(1)} day(s)
      </p>
      <ul className="space-y-0.5 max-h-40 overflow-auto">
        {month.entries.map((e, i) => (
          <li key={i}>
            {e.siteName} ({e.designation || "—"}) — {e.plannedDays.toFixed(1)}d
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Full picture of one person: every site/designation they're on, Active and Left — not just the one
 * row you clicked. Opened from the Data Entry table, the Planning view, and the clash banner. */
const CLIENT_NAME: Record<SubStaffClientCategory, string> = { MORTH: "MORTH", NHAI: "NHAI", NH_DIVISION: "NH Division", OTHER: "Other" };

export function StaffProfileDialog({
  staffName,
  onClose,
  designationFilter = "",
  projectFilter = "",
  clientCategory,
  readOnly = false,
  initialYear,
  initialMonth
}: {
  staffName: string | null;
  onClose: () => void;
  /** Opened from a client tab (NHAI, MORTH, ...): show only that client's sites, totals and plan —
   * each client is planned on its own 30 days. Omit to show every client. */
  clientCategory?: SubStaffClientCategory;
  /** Mirrors the Data Entry / Planning page filters, so the month-by-month breakdown below reflects
   * what the user was already looking at, not every assignment this person has. */
  designationFilter?: string;
  projectFilter?: string;
  /** View only (HOD): same details, nothing editable and no AI placement. */
  readOnly?: boolean;
  /** Month the plan opens on — defaults to the current one. Read once, when first mounted. */
  initialYear?: number;
  initialMonth?: number;
}) {
  const queryClient = useQueryClient();
  const now = new Date();
  const [planYear, setPlanYear] = useState(initialYear ?? now.getFullYear());
  const [planMonth, setPlanMonth] = useState(initialMonth ?? now.getMonth() + 1);
  const yearOptions = Array.from({ length: 6 }, (_, i) => now.getFullYear() - 1 + i);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["sub-staff-profile", staffName],
    queryFn: () => api.getSubStaffAssignments({ staffName: staffName ?? undefined }),
    enabled: Boolean(staffName)
  });

  const { data: planRows = [], isLoading: loadingPlan } = useQuery({
    queryKey: ["sub-staff-plan", planYear, planMonth],
    queryFn: () => api.getSubStaffPlan(planYear, planMonth),
    enabled: Boolean(staffName)
  });

  const setPlanDatesMutation = useMutation({
    mutationFn: ({ assignmentId, from, to }: { assignmentId: string; from: number | null; to: number | null }) =>
      api.setSubStaffPlanDates(assignmentId, planYear, planMonth, from, to),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sub-staff-plan", planYear, planMonth] }),
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not set the dates")
  });

  const setPlanDayMutation = useMutation({
    mutationFn: ({ assignmentId, field, value }: { assignmentId: string; field: "construction" | "dlp"; value: number }) =>
      api.setSubStaffPlanDay(assignmentId, planYear, planMonth, field, value),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sub-staff-plan", planYear, planMonth] })
  });

  const confirmPlanDayMutation = useMutation({
    mutationFn: ({ assignmentId, confirmed }: { assignmentId: string; confirmed: boolean }) =>
      api.confirmSubStaffPlanDay(assignmentId, planYear, planMonth, confirmed),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sub-staff-plan", planYear, planMonth] })
  });

  const updateMmMutation = useMutation({
    mutationFn: ({ assignmentId, field, value }: { assignmentId: string; field: "totalMm" | "usedMm"; value: number }) =>
      api.updateSubStaffAssignment(assignmentId, { [field]: value }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sub-staff-profile", staffName] }),
        queryClient.invalidateQueries({ queryKey: ["sub-staff-plan", planYear, planMonth] }),
        queryClient.invalidateQueries({ queryKey: ["sub-staff-assignments"] })
      ]);
    }
  });

  const normalized = staffName?.trim().toLowerCase();
  const [showAllClients, setShowAllClients] = useState(false);
  useEffect(() => setShowAllClients(false), [staffName, clientCategory]);
  const onlyClient = clientCategory && !showAllClients ? clientCategory : undefined;
  const allMatches = rows.filter((r) => r.staffName.trim().toLowerCase() === normalized);
  const matches = onlyClient ? allMatches.filter((r) => r.clientCategory === onlyClient) : allMatches;
  const totalMm = matches.reduce((s, r) => s + r.totalMm, 0);
  const usedMm = matches.reduce((s, r) => s + r.usedMm, 0);

  const filteredMatches = useMemo(() => {
    const designationQ = designationFilter.trim().toLowerCase();
    const projectQ = projectFilter.trim().toLowerCase();
    return matches.filter(
      (r) =>
        (!designationQ || r.designation.toLowerCase().includes(designationQ)) &&
        (!projectQ || r.siteName.toLowerCase().includes(projectQ))
    );
  }, [matches, designationFilter, projectFilter]);

  const monthly = useMemo(() => buildMonthlyBreakdown(filteredMatches), [filteredMatches]);
  const filtersActive = Boolean(designationFilter.trim() || projectFilter.trim());

  // Every project this person is on this month (ignoring page filters) — the attendance plan PDF needs
  // the whole 30-day picture, not just the filtered rows.
  const personMonthRows = useMemo(
    () =>
      planRows.filter(
        (r) =>
          r.assignment.staffName.trim().toLowerCase() === normalized &&
          (!onlyClient || r.assignment.clientCategory === onlyClient)
      ),
    [planRows, normalized, onlyClient]
  );

  // No MM left to plan on any active site (MM used up, or every project's period is over): this person
  // is free to be deployed elsewhere in their designation.
  const activeMatches = matches.filter((r) => r.status === "ACTIVE");
  const freeForDeployment =
    activeMatches.length > 0 &&
    (activeMatches.every((r) => r.totalMm - r.usedMm <= 0.01) ||
      (personMonthRows.length > 0 && personMonthRows.every((r) => r.metrics.suggestedDaysPerMonth <= 0)));

  return (
    <Dialog open={Boolean(staffName)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[98vw] max-w-[98vw] h-[96vh] max-h-[96vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{staffName}</DialogTitle>
          <DialogDescription>
            {onlyClient ? (
              <>
                <span className="font-medium text-foreground">{CLIENT_NAME[onlyClient]} sites only</span>
                {allMatches.length > matches.length ? (
                  <button
                    type="button"
                    className="mx-1.5 underline underline-offset-2 hover:text-foreground"
                    onClick={() => setShowAllClients(true)}
                  >
                    show all {allMatches.length} (all clients)
                  </button>
                ) : null}
                {" · "}
              </>
            ) : clientCategory && showAllClients ? (
              <>
                <span className="font-medium text-foreground">All clients</span>
                <button
                  type="button"
                  className="mx-1.5 underline underline-offset-2 hover:text-foreground"
                  onClick={() => setShowAllClients(false)}
                >
                  back to {CLIENT_NAME[clientCategory]} only
                </button>
                {" · "}
              </>
            ) : null}
            {matches.length} assignment(s){onlyClient ? "" : " across all sites"} — Total MM {totalMm.toFixed(2)} · Used{" "}
            {usedMm.toFixed(2)} · Balance {(totalMm - usedMm).toFixed(2)}
            {filtersActive ? " · breakdown below matches your current page filters" : null}
            {readOnly ? null : " · click a Total MM or Used MM value below to correct it directly"}
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-6">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading...
          </p>
        ) : matches.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">No assignments found.</p>
        ) : (
          <div className="space-y-6">
            <div className="overflow-x-auto rounded-xl border border-border/40">
              <table className="w-full text-xs min-w-[760px]">
                <thead>
                  <tr className="bg-secondary/30 text-muted-foreground">
                    <th className="p-2 text-left font-medium">Project</th>
                    <th className="p-2 text-left font-medium">Designation</th>
                    <th className="p-2 text-right font-medium">Rate</th>
                    <th className="p-2 text-right font-medium">Total MM</th>
                    <th className="p-2 text-right font-medium">Used MM</th>
                    <th className="p-2 text-right font-medium">Staff Balance MM</th>
                    <th className="p-2 text-left font-medium">Start</th>
                    <th className="p-2 text-left font-medium">End</th>
                    <th className="p-2 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {matches.map((entry) => (
                    <tr key={entry.id} className="border-t border-border/20">
                      <td className="p-2">{entry.siteName || "—"}</td>
                      <td className="p-2">{entry.designation || "—"}</td>
                      <td className="p-2 text-right tabular-nums">{money(entry.rate)}</td>
                      <td className="p-2 text-right">
                        {readOnly ? entry.totalMm.toFixed(2) : (
                        <input
                          type="number"
                          step="0.01"
                          defaultValue={entry.totalMm}
                          key={`${entry.id}-totalMm-${entry.totalMm}`}
                          className="w-20 text-right tabular-nums bg-transparent border border-transparent hover:border-border/50 focus:border-border focus:bg-secondary/40 rounded px-1 py-0.5"
                          onBlur={(e) => {
                            const next = Number(e.target.value) || 0;
                            if (next !== entry.totalMm) {
                              updateMmMutation.mutate({ assignmentId: entry.id, field: "totalMm", value: next });
                            }
                          }}
                        />
                        )}
                      </td>
                      <td className="p-2 text-right">
                        {readOnly ? entry.usedMm.toFixed(2) : (
                        <input
                          type="number"
                          step="0.01"
                          defaultValue={entry.usedMm}
                          key={`${entry.id}-usedMm-${entry.usedMm}`}
                          className="w-20 text-right tabular-nums bg-transparent border border-transparent hover:border-border/50 focus:border-border focus:bg-secondary/40 rounded px-1 py-0.5"
                          onBlur={(e) => {
                            const next = Number(e.target.value) || 0;
                            if (next !== entry.usedMm) {
                              updateMmMutation.mutate({ assignmentId: entry.id, field: "usedMm", value: next });
                            }
                          }}
                        />
                        )}
                      </td>
                      <td className="p-2 text-right tabular-nums font-medium">
                        {(entry.totalMm - entry.usedMm).toFixed(2)}
                      </td>
                      <td className="p-2 whitespace-nowrap">{formatDate(entry.startDate)}</td>
                      <td className="p-2 whitespace-nowrap">{formatDate(entry.endDate)}</td>
                      <td className="p-2">
                        <Badge variant={entry.status === "ACTIVE" ? "secondary" : "outline"}>{entry.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {freeForDeployment && staffName ? (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-4 space-y-3">
                <p className="text-sm font-semibold inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                  <UserCheck className="h-4 w-4" /> Free for deployment
                </p>
                <p className="text-xs text-muted-foreground">
                  {staffName} has no MM balance left to plan on any current site (MM used up or the project period is
                  over).{readOnly ? "" : " Suggested open / vacated positions for the same designation:"}
                </p>
                {readOnly ? null : <PlacementSuggestionsPanel
                  queryKey={["staff-placement", staffName.trim().toLowerCase()]}
                  personName={staffName}
                  fetchSaved={() => api.getSavedStaffPlacement(staffName)}
                  fetchNew={(regenerate) => api.getStaffPlacement(staffName, regenerate)}
                />}
              </div>
            ) : null}

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 className="text-sm font-semibold">This month's plan — Construction &amp; DLP planned days</h4>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5 h-8 text-xs"
                    disabled={loadingPlan || personMonthRows.length === 0}
                    title="All of this person's projects for the selected month, with how the days were split"
                    onClick={() => downloadStaffMonthlyPlanReport(planYear, planMonth, [personMonthRows])}
                  >
                    <Download className="h-3.5 w-3.5" /> Plan PDF
                  </Button>
                  <Select value={String(planMonth)} onValueChange={(v) => setPlanMonth(Number(v))}>
                    <SelectTrigger className="w-36 h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MONTH_NAMES.map((name, i) => (
                        <SelectItem key={name} value={String(i + 1)}>
                          {name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={String(planYear)} onValueChange={(v) => setPlanYear(Number(v))}>
                    <SelectTrigger className="w-24 h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {yearOptions.map((y) => (
                        <SelectItem key={y} value={String(y)}>
                          {y}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {loadingPlan ? (
                <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-4">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading plan...
                </p>
              ) : personMonthRows.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center border border-dashed border-border/40 rounded-xl">
                  No active assignments for this person in this month.
                </p>
              ) : (
                // One table per client type — NHAI, MORTH, NH Division and Other each have their own 30 days.
                <div className="space-y-4">
                  {(["NHAI", "MORTH", "NH_DIVISION", "OTHER"] as SubStaffClientCategory[])
                    .map((client) => ({ client, rows: personMonthRows.filter((r) => r.assignment.clientCategory === client) }))
                    .filter((g) => g.rows.length > 0)
                    .map(({ client, rows: clientRows }) => {
                      const days = clientRows.reduce((sum, r) => sum + r.plannedDaysConstruction + r.plannedDaysDlp, 0);
                      return (
                        <div key={client} className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold">{CLIENT_NAME[client]} sites</span>
                            <Badge variant={days > 30.05 ? "destructive" : "secondary"}>{days.toFixed(1)} / 30 days</Badge>
                          </div>
                          <SubStaffPlanTable
                            planYear={planYear}
                            planMonth={planMonth}
                            onEditPlanDates={readOnly ? undefined : (assignmentId, from, to) => setPlanDatesMutation.mutate({ assignmentId, from, to })}
                            rows={clientRows}
                            firstColumnLabel="Project"
                            renderFirstColumn={(row) => row.assignment.siteName || "—"}
                            onEditPlanDay={readOnly ? undefined : (assignmentId, field, value) => setPlanDayMutation.mutate({ assignmentId, field, value })}
                            onConfirmPlanDay={readOnly ? undefined : (assignmentId, confirmed) => confirmPlanDayMutation.mutate({ assignmentId, confirmed })}
                            budgetScope="person"
                          />
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h4 className="text-sm font-semibold">Month-by-month work breakdown</h4>
              {monthly.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center border border-dashed border-border/40 rounded-xl">
                  No planned-days data yet for this person{filtersActive ? " (under the current filters)" : ""} —
                  generate a plan on the Planning tab to populate this.
                </p>
              ) : (
                <>
                  <ChartContainer config={monthlyChartConfig} className="h-[260px] w-full aspect-auto">
                    <BarChart data={monthly} margin={{ top: 8, right: 12, left: 8, bottom: 32 }}>
                      <CartesianGrid vertical={false} strokeDasharray="4 4" />
                      <XAxis
                        dataKey="label"
                        interval={0}
                        angle={-35}
                        textAnchor="end"
                        height={56}
                        tick={{ fontSize: 11 }}
                      />
                      <YAxis tick={{ fontSize: 11 }} width={40} />
                      <Tooltip content={<MonthTooltip />} cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} />
                      <Bar dataKey="totalDays" fill="var(--color-totalDays)" radius={[4, 4, 0, 0]} maxBarSize={44} />
                    </BarChart>
                  </ChartContainer>

                  <div className="overflow-x-auto rounded-xl border border-border/40">
                    <table className="w-full text-xs min-w-[520px]">
                      <thead>
                        <tr className="bg-secondary/30 text-muted-foreground">
                          <th className="p-2 text-left font-medium w-32">Month</th>
                          <th className="p-2 text-left font-medium">Project</th>
                          <th className="p-2 text-left font-medium">Designation</th>
                          <th className="p-2 text-right font-medium">Planned Days</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthly.map((month) =>
                          month.entries.map((entry, i) => (
                            <tr key={`${month.key}-${entry.siteName}-${i}`} className="border-t border-border/20">
                              {i === 0 ? (
                                <td className="p-2 font-medium align-top" rowSpan={month.entries.length}>
                                  {month.label}
                                </td>
                              ) : null}
                              <td className="p-2">{entry.siteName}</td>
                              <td className="p-2">{entry.designation || "—"}</td>
                              <td className="p-2 text-right tabular-nums">{entry.plannedDays.toFixed(1)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            className="gap-1.5"
            disabled={matches.length === 0}
            onClick={() => staffName && downloadStaffDistributionReport(staffName, matches)}
          >
            <Download className="h-4 w-4" />
            Download Report
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
