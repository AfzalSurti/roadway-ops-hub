import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/api";
import { toast } from "sonner";
import type { SubStaffAssignment, SubStaffClientCategory } from "@/lib/domain";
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
import { Download, Loader2, Pencil, UserCog, UserPlus } from "lucide-react";
import { downloadProjectStaffReport } from "@/lib/sub-staff-pdf";
import { buildMonthlyBreakdown, type MonthlyBreakdownMonth } from "@/lib/sub-staff-timeline";
import { ReplaceStaffDialog } from "@/components/substaff/ReplaceStaffDialog";
import { SubStaffPlanTable } from "@/components/substaff/SubStaffPlanTable";
import { ProjectBillingBar } from "@/components/substaff/ProjectBillingBar";
import { SubStaffRecordDialog } from "@/components/substaff/SubStaffRecordDialog";
import { subStaffFormFromEntry, type SubStaffFormState } from "@/components/substaff/SubStaffFormFields";
import { invalidateSubStaffViews, isOpenSlotName, toDateInput, toMonthInput } from "@/lib/sub-staff-ui";
import type { ProjectOption } from "@/components/substaff/SubStaffFormFields";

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
            {e.staffName} ({e.designation || "—"}) — {e.plannedDays.toFixed(1)}d
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Every staff member on one project, Active and Left — opened by clicking a project name anywhere. */
export function ProjectProfileDialog({
  projectName,
  onClose,
  designationFilter = "",
  staffNameFilter = "",
  designationOptions = [],
  staffNameOptions = [],
  projectOptions = [],
  readOnly = false,
  initialYear,
  initialMonth
}: {
  projectName: string | null;
  onClose: () => void;
  /** Mirrors the Data Entry / Planning page filters, so the month-by-month breakdown below reflects
   * what the user was already looking at, not every record on the project. */
  designationFilter?: string;
  staffNameFilter?: string;
  /** For the Add / Edit / Replace forms — not needed when read-only. */
  designationOptions?: string[];
  staffNameOptions?: string[];
  projectOptions?: ProjectOption[];
  /** View only (HOD): same details, nothing editable. */
  readOnly?: boolean;
  /** Month the plan opens on — defaults to the current one. Read once, when first mounted. */
  initialYear?: number;
  initialMonth?: number;
}) {
  const queryClient = useQueryClient();
  const [replacingAssignment, setReplacingAssignment] = useState<SubStaffAssignment | null>(null);
  const [editingEntry, setEditingEntry] = useState<SubStaffAssignment | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState("");
  const [newClient, setNewClient] = useState<SubStaffClientCategory | "">("");
  const [addTemplate, setAddTemplate] = useState<Partial<SubStaffFormState> | null>(null);
  const now = new Date();
  const [planYear, setPlanYear] = useState(initialYear ?? now.getFullYear());
  const [planMonth, setPlanMonth] = useState(initialMonth ?? now.getMonth() + 1);
  const yearOptions = Array.from({ length: 6 }, (_, i) => now.getFullYear() - 1 + i);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["sub-staff-project-profile", projectName],
    queryFn: () => api.getSubStaffAssignments({ siteName: projectName ?? undefined }),
    enabled: Boolean(projectName)
  });

  const { data: planRows = [], isLoading: loadingPlan } = useQuery({
    queryKey: ["sub-staff-plan", planYear, planMonth],
    queryFn: () => api.getSubStaffPlan(planYear, planMonth),
    enabled: Boolean(projectName)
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
    onSuccess: () => invalidateSubStaffViews(queryClient)
  });

  const renameMutation = useMutation({
    mutationFn: () =>
      api.renameSubStaffProject(
        projectName ?? "",
        newName.trim() && newName.trim() !== projectName ? newName.trim() : undefined,
        newClient || undefined
      ),
    onSuccess: async (r) => {
      toast.success(`Updated ${r.updatedCount} staff record(s) — project is now "${r.siteName}"`);
      setRenaming(false);
      await invalidateSubStaffViews(queryClient);
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
      onClose(); // the popup was opened by the old name — reopen it from the list
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not rename")
  });

  const updateBillingMutation = useMutation({
    mutationFn: ({ assignmentId, patch }: { assignmentId: string; patch: Partial<SubStaffAssignment> }) =>
      api.updateSubStaffAssignment(assignmentId, patch),
    onSuccess: () => invalidateSubStaffViews(queryClient)
  });

  const normalized = projectName?.trim().toLowerCase();
  const matches = rows.filter((r) => r.siteName.trim().toLowerCase() === normalized);
  const totalMm = matches.reduce((s, r) => s + r.totalMm, 0);

  /**
   * Replace is offered for anyone active, and for someone who has Left with MM still unused until a
   * named person has actually taken over their position ("Replacement for <name>"). If an open
   * "TO BE NAME" slot was opened for them, Replace fills that slot instead of adding a second record.
   */
  const canReplace = (entry: SubStaffAssignment) => {
    if (entry.status === "ACTIVE") return true;
    if (entry.totalMm - entry.usedMm <= 0.01) return false;
    const marker = `replacement for ${entry.staffName.trim().toLowerCase()}`;
    return !matches.some(
      (r) =>
        r.status === "ACTIVE" &&
        !isOpenSlotName(r.staffName) &&
        r.designation.trim().toLowerCase() === entry.designation.trim().toLowerCase() &&
        r.remark.trim().toLowerCase().startsWith(marker)
    );
  };

  /** New staff on this project start with its project, client, co-ordinator and period already filled in. */
  const openAddStaff = () => {
    const base = matches.find((r) => r.status === "ACTIVE") ?? matches[0];
    if (!base) return;
    const prefilled = subStaffFormFromEntry(base);
    setAddTemplate({
      ...prefilled,
      staffName: "",
      designation: "",
      rate: "",
      mmConstruction: "",
      mmDlp: "",
      mmEot: "",
      mmEotConstruction: "",
      mmEotDlp: "",
      totalMm: "",
      usedMm: "",
      remark: "",
      status: "ACTIVE"
    });
  };
  const usedMm = matches.reduce((s, r) => s + r.usedMm, 0);

  const filteredMatches = useMemo(() => {
    const designationQ = designationFilter.trim().toLowerCase();
    const staffQ = staffNameFilter.trim().toLowerCase();
    return matches.filter(
      (r) =>
        (!designationQ || r.designation.toLowerCase().includes(designationQ)) &&
        (!staffQ || r.staffName.toLowerCase().includes(staffQ))
    );
  }, [matches, designationFilter, staffNameFilter]);

  const monthly = useMemo(() => buildMonthlyBreakdown(filteredMatches), [filteredMatches]);
  const filtersActive = Boolean(designationFilter.trim() || staffNameFilter.trim());

  const thisMonthRows = useMemo(() => {
    const designationQ = designationFilter.trim().toLowerCase();
    const staffQ = staffNameFilter.trim().toLowerCase();
    return planRows.filter(
      (r) =>
        r.assignment.siteName.trim().toLowerCase() === normalized &&
        (!designationQ || r.assignment.designation.toLowerCase().includes(designationQ)) &&
        (!staffQ || r.assignment.staffName.toLowerCase().includes(staffQ))
    );
  }, [planRows, normalized, designationFilter, staffNameFilter]);

  return (
    <>
    <Dialog open={Boolean(projectName)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[98vw] max-w-[98vw] h-[96vh] max-h-[96vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {projectName}
            {matches[0] ? (
              <Badge variant="outline" className="text-[11px]">
                {{ MORTH: "MORTH", NHAI: "NHAI", NH_DIVISION: "NH Division", OTHER: "Other" }[matches[0].clientCategory]}
              </Badge>
            ) : null}
            {readOnly ? null : <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() => {
                setNewName(projectName ?? "");
                setNewClient(matches[0]?.clientCategory ?? "");
                setRenaming((v) => !v);
              }}
            >
              Rename / Change Client
            </Button>}
          </DialogTitle>
          {renaming ? (
            <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border/40 bg-secondary/20 p-3">
              <label className="text-[11px] text-muted-foreground">
                Project name
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="block mt-0.5 w-72 px-2 py-1.5 rounded-lg bg-secondary/50 border border-border/50 text-sm text-foreground"
                />
              </label>
              <label className="text-[11px] text-muted-foreground">
                Client
                <select
                  value={newClient}
                  onChange={(e) => setNewClient(e.target.value as SubStaffClientCategory)}
                  className="block mt-0.5 px-2 py-1.5 rounded-lg bg-secondary/50 border border-border/50 text-sm text-foreground"
                >
                  <option value="NHAI">NHAI</option>
                  <option value="MORTH">MORTH</option>
                  <option value="NH_DIVISION">NH Division</option>
                  <option value="OTHER">Other</option>
                </select>
              </label>
              <Button size="sm" disabled={renameMutation.isPending || !newName.trim()} onClick={() => renameMutation.mutate()}>
                Save for all {matches.length} record(s)
              </Button>
              <p className="basis-full text-[11px] text-muted-foreground">
                Renames the project everywhere (staff records and the project itself) and sets the client for all its staff.
                If the new name already exists as another project, use Fix Duplicates to merge them.
              </p>
            </div>
          ) : null}
          <DialogDescription>
            {matches.length} staff record(s) on this project — Total MM {totalMm.toFixed(2)} · Used{" "}
            {usedMm.toFixed(2)} · Balance {(totalMm - usedMm).toFixed(2)}
            {filtersActive ? " · breakdown below matches your current page filters" : null}
            {readOnly ? null : " · Total MM, Used MM and Last Billed Month / Date can be corrected directly in the table"}
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-6">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading...
          </p>
        ) : matches.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">No staff records found for this project.</p>
        ) : (
          <div className="space-y-6">
            {projectName && !readOnly ? <ProjectBillingBar projectName={projectName} rows={matches} /> : null}
            {readOnly ? null : <div className="flex justify-end">
              <Button size="sm" className="gap-1.5" onClick={openAddStaff}>
                <UserPlus className="h-4 w-4" /> Add Staff to this project
              </Button>
            </div>}
            <div className="overflow-x-auto rounded-xl border border-border/40">
              <table className="w-full text-xs min-w-[1250px]">
                <thead>
                  <tr className="bg-secondary/30 text-muted-foreground">
                    <th className="p-2 text-left font-medium">Staff Name</th>
                    <th className="p-2 text-left font-medium">Designation</th>
                    <th className="p-2 text-left font-medium">Co-Ordinator</th>
                    <th className="p-2 text-right font-medium">Rate</th>
                    <th className="p-2 text-right font-medium">Total MM</th>
                    <th className="p-2 text-right font-medium">Used MM</th>
                    <th className="p-2 text-right font-medium">Staff Balance MM</th>
                    <th className="p-2 text-left font-medium">Last Billed Month</th>
                    <th className="p-2 text-left font-medium">Last Billed Date</th>
                    <th className="p-2 text-right font-medium">Billed Months</th>
                    <th className="p-2 text-left font-medium">Start</th>
                    <th className="p-2 text-left font-medium">End</th>
                    <th className="p-2 text-left font-medium">Status</th>
                    {readOnly ? null : <th className="p-2 text-left font-medium">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {matches.map((entry) => (
                    <tr key={entry.id} className="border-t border-border/20">
                      <td className="p-2 font-medium">{entry.staffName}</td>
                      <td className="p-2">{entry.designation || "—"}</td>
                      <td className="p-2">{entry.coOrdinator || "—"}</td>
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
                      <td className="p-2">
                        {readOnly ? (entry.lastBilledMonth ? new Date(entry.lastBilledMonth).toLocaleDateString("en-IN", { month: "short", year: "numeric" }) : "—") : (
                        <input
                          type="month"
                          defaultValue={toMonthInput(entry.lastBilledMonth)}
                          key={`${entry.id}-lbm-${entry.lastBilledMonth}`}
                          className="w-[112px] tabular-nums bg-transparent border border-transparent hover:border-border/50 focus:border-border focus:bg-secondary/40 rounded px-1 py-0.5"
                          onBlur={(e) => {
                            const v = e.target.value;
                            if (v !== toMonthInput(entry.lastBilledMonth)) {
                              updateBillingMutation.mutate({
                                assignmentId: entry.id,
                                patch: { lastBilledMonth: v ? `${v}-01` : null }
                              });
                            }
                          }}
                        />
                        )}
                      </td>
                      <td className="p-2">
                        {readOnly ? (formatDate(entry.lastBilledDate)) : (
                        <input
                          type="date"
                          defaultValue={toDateInput(entry.lastBilledDate)}
                          key={`${entry.id}-lbd-${entry.lastBilledDate}`}
                          className="w-[120px] tabular-nums bg-transparent border border-transparent hover:border-border/50 focus:border-border focus:bg-secondary/40 rounded px-1 py-0.5"
                          onBlur={(e) => {
                            const v = e.target.value;
                            if (v === toDateInput(entry.lastBilledDate)) return;
                            const patch: Partial<SubStaffAssignment> = { lastBilledDate: v || null };
                            if (v && v.slice(0, 7) !== toMonthInput(entry.lastBilledMonth)) patch.lastBilledMonth = `${v.slice(0, 7)}-01`;
                            updateBillingMutation.mutate({ assignmentId: entry.id, patch });
                          }}
                        />
                        )}
                      </td>
                      <td className="p-2 text-right tabular-nums text-muted-foreground">
                        {entry.startDate && entry.lastBilledDate
                          ? Math.max(
                              0,
                              ((new Date(entry.lastBilledDate).getTime() - new Date(entry.startDate).getTime()) /
                                86_400_000 /
                                365) *
                                12
                            ).toFixed(2)
                          : "—"}
                      </td>
                      <td className="p-2 whitespace-nowrap">{formatDate(entry.startDate)}</td>
                      <td className="p-2 whitespace-nowrap">{formatDate(entry.endDate)}</td>
                      <td className="p-2">
                        <Badge variant={entry.status === "ACTIVE" ? "secondary" : "outline"}>{entry.status}</Badge>
                      </td>
                      {readOnly ? null : <td className="p-2">
                        <div className="flex gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="gap-1 h-7 text-xs"
                            onClick={() => setEditingEntry(entry)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          {canReplace(entry) ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="gap-1 h-7 text-xs"
                              onClick={() => setReplacingAssignment(entry)}
                            >
                              <UserCog className="h-3.5 w-3.5" />
                              Replace
                            </Button>
                          ) : null}
                        </div>
                      </td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 className="text-sm font-semibold">This month's plan — Construction &amp; DLP planned days</h4>
                <div className="flex gap-2">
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
              ) : thisMonthRows.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center border border-dashed border-border/40 rounded-xl">
                  No active assignments on this project for this month{filtersActive ? " (under the current filters)" : ""}.
                </p>
              ) : (
                <SubStaffPlanTable
                  planYear={planYear}
                  planMonth={planMonth}
                  onEditPlanDates={readOnly ? undefined : (assignmentId, from, to) => setPlanDatesMutation.mutate({ assignmentId, from, to })}
                  rows={thisMonthRows}
                  firstColumnLabel="Staff Name"
                  renderFirstColumn={(row) => row.assignment.staffName}
                  onEditPlanDay={readOnly ? undefined : (assignmentId, field, value) => setPlanDayMutation.mutate({ assignmentId, field, value })}
                  onConfirmPlanDay={readOnly ? undefined : (assignmentId, confirmed) => confirmPlanDayMutation.mutate({ assignmentId, confirmed })}
                  budgetScope="independent"
                />
              )}
            </div>

            <div className="space-y-3">
              <h4 className="text-sm font-semibold">Month-by-month work breakdown</h4>
              {monthly.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center border border-dashed border-border/40 rounded-xl">
                  No planned-days data yet for this project{filtersActive ? " (under the current filters)" : ""} —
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
                          <th className="p-2 text-left font-medium">Staff Name</th>
                          <th className="p-2 text-left font-medium">Designation</th>
                          <th className="p-2 text-right font-medium">Planned Days</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthly.map((month) =>
                          month.entries.map((entry, i) => (
                            <tr key={`${month.key}-${entry.staffName}-${i}`} className="border-t border-border/20">
                              {i === 0 ? (
                                <td className="p-2 font-medium align-top" rowSpan={month.entries.length}>
                                  {month.label}
                                </td>
                              ) : null}
                              <td className="p-2">{entry.staffName}</td>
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
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            className="gap-1.5"
            disabled={matches.length === 0}
            onClick={() => projectName && downloadProjectStaffReport(projectName, matches)}
          >
            <Download className="h-4 w-4" />
            Download Report
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    {readOnly ? null : <>
    <SubStaffRecordDialog
      entry={editingEntry}
      addTemplate={addTemplate}
      onClose={() => {
        setEditingEntry(null);
        setAddTemplate(null);
      }}
      projectOptions={projectOptions}
    />
    <ReplaceStaffDialog
      assignment={replacingAssignment}
      onClose={() => setReplacingAssignment(null)}
      designationOptions={designationOptions}
      staffNameOptions={staffNameOptions}
      projectOptions={projectOptions}
    />
    </>}
    </>
  );
}
