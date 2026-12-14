import { Fragment, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Info, Search, Wand2 } from "lucide-react";
import type { SubStaffPhase, SubStaffPlanRow } from "@/lib/domain";
import { PlanDatesCell } from "@/components/substaff/PlanDatesCell";

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value || 0);
}

const PHASE_BADGE: Record<SubStaffPhase, { label: string; className: string }> = {
  CONSTRUCTION: { label: "Construction", className: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30" },
  DLP: { label: "DLP", className: "bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30" },
  COMPLETED: { label: "Completed", className: "bg-muted text-muted-foreground border-border/50" }
};

const CLIENT_SHORT: Record<string, string> = { MORTH: "MORTH", NHAI: "NHAI", NH_DIVISION: "NH Division", OTHER: "Other" };

export function PhaseBadge({ phase }: { phase: SubStaffPhase }) {
  const { label, className } = PHASE_BADGE[phase];
  return (
    <Badge variant="outline" className={`whitespace-nowrap ${className}`}>
      {label}
    </Badge>
  );
}

/**
 * The Construction/DLP planning table — balance, remaining time, suggested days and the two editable
 * Planned Days boxes. Shared by the Planning tab (one row per site per person) and the Staff/Project
 * profile popups. Each project is in exactly one phase in a given month (worked out on the server from
 * Start Date -> Last Billed Date), so only that phase's box is editable. Typing a number sticks as a
 * manual override; the boxes otherwise show whatever's actually saved — never a not-yet-saved guess.
 */
export function SubStaffPlanTable({
  rows,
  firstColumnLabel,
  renderFirstColumn,
  onEditPlanDay,
  onConfirmPlanDay,
  onFindOpenPositions,
  onEditPlanDates,
  planYear,
  planMonth,
  budgetScope
}: {
  rows: SubStaffPlanRow[];
  firstColumnLabel: string;
  renderFirstColumn: (row: SubStaffPlanRow) => ReactNode;
  /** Omit for a view-only table: days show as plain numbers, with no Use Suggested / Confirm controls. */
  onEditPlanDay?: (assignmentId: string, field: "construction" | "dlp", value: number) => void;
  /** Ticking "Confirmed" locks this row's current numbers so a later Generate/Refresh never silently
   * rewrites them — optional since the read-only history views don't need it. */
  onConfirmPlanDay?: (assignmentId: string, confirmed: boolean) => void;
  /** Shown as a small action once a row is Completed, to look for an unfilled ("TO BE NAME") slot in the
   * same designation this person could move into next — optional for the same reason. */
  onFindOpenPositions?: (assignmentId: string) => void;
  /** "person": every row here belongs to the same person, so one "Use Suggested" button applies the
   * server's split of their 30-day month across all of them. "independent": each row is a different
   * person (e.g. all staff on one project) — each row gets its own small action instead. */
  budgetScope: "person" | "independent";
  /** Set a row's dates by hand (days of the month); null/null = back to automatic. Omit = read-only. */
  onEditPlanDates?: (assignmentId: string, from: number | null, to: number | null) => void;
  /** The month the rows are for — needed to edit dates. */
  planYear?: number;
  planMonth?: number;
}) {
  const readOnly = !onEditPlanDay;
  const showConfirmed = readOnly || Boolean(onConfirmPlanDay);
  const showRowAction = !readOnly && budgetScope === "independent";
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleExpanded = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // The server already fits these into the person's 30-day month (one phase per project, confirmed rows
  // counted first, then soonest-ending / highest-rate sites) — so this button just applies them.
  const applyRecommended = (row: SubStaffPlanRow) => {
    if (row.recommendedDaysConstruction !== row.plannedDaysConstruction) {
      onEditPlanDay?.(row.assignment.id, "construction", row.recommendedDaysConstruction);
    }
    if (row.recommendedDaysDlp !== row.plannedDaysDlp) {
      onEditPlanDay?.(row.assignment.id, "dlp", row.recommendedDaysDlp);
    }
  };
  const applyBalanced = () => {
    for (const row of rows) {
      if (row.autoPlanned) applyRecommended(row); // confirmed rows keep their numbers
    }
  };

  const columnCount = 14 + (showConfirmed ? 1 : 0) + (showRowAction ? 1 : 0);

  return (
    <div className="space-y-2">
      {!readOnly && budgetScope === "person" ? (
        <div className="flex justify-end">
          <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={applyBalanced}>
            <Wand2 className="h-3.5 w-3.5" />
            Use Suggested (fits this person's 30-day month)
          </Button>
        </div>
      ) : null}
      <div className="overflow-x-auto rounded-xl border border-border/40">
        <table className="w-full text-xs min-w-[1500px]">
          <thead>
            <tr className="border-b border-border/30 text-muted-foreground">
              <th className="text-left p-2 font-medium">{firstColumnLabel}</th>
              <th className="text-left p-2 font-medium">Designation</th>
              <th className="text-left p-2 font-medium">Phase this month</th>
              <th className="text-right p-2 font-medium">Staff Balance MM (Constr.)</th>
              <th className="text-right p-2 font-medium">Staff Balance MM (DLP)</th>
              <th className="text-right p-2 font-medium">Project Remaining Months (Constr.)</th>
              <th className="text-right p-2 font-medium">Project Remaining Months (DLP)</th>
              <th className="text-right p-2 font-medium">Constr. Suggested Days</th>
              <th className="text-right p-2 font-medium">DLP Suggested Days</th>
              <th className="text-right p-2 font-medium">Potential Loss</th>
              <th className="text-left p-2 font-medium" title="The planned days as calendar dates, across all of this person's sites">
                Dates
              </th>
              <th className="text-right p-2 font-medium w-28">Construction Planned Days</th>
              <th className="text-right p-2 font-medium w-28">DLP Planned Days</th>
              {showConfirmed ? <th className="text-center p-2 font-medium">Confirmed</th> : null}
              {showRowAction ? <th className="text-left p-2 font-medium">&nbsp;</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const phase = row.metrics.currentPhase;
              const completed = phase === "COMPLETED";
              const isOpen = expanded.has(row.assignment.id);
              const totalPlanned = row.plannedDaysConstruction + row.plannedDaysDlp;
              const budgetUsedElsewhere =
                !completed && row.autoPlanned && row.metrics.suggestedDaysPerMonth > 0 && totalPlanned === 0;
              const differsFromRecommendation =
                row.autoPlanned &&
                (row.recommendedDaysConstruction !== row.plannedDaysConstruction ||
                  row.recommendedDaysDlp !== row.plannedDaysDlp);
              const consLocked = phase !== "CONSTRUCTION";
              const dlpLocked = phase !== "DLP";
              return (
                <Fragment key={row.assignment.id}>
                  <tr className={isOpen ? "" : "border-b border-border/10 last:border-0"}>
                    <td className="p-2">
                      {renderFirstColumn(row)}
                      {row.assignment.status === "LEFT" ? (
                        <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                          {row.assignment.staffName} left — days planned for the {row.assignment.designation || "designation"},
                          for whoever is deployed
                        </div>
                      ) : null}
                      {completed && onFindOpenPositions ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="gap-1 h-6 px-1.5 ml-1 text-[11px] text-muted-foreground hover:text-foreground"
                          title="Find an unfilled position in the same designation this person could move into"
                          onClick={() => onFindOpenPositions(row.assignment.id)}
                        >
                          <Search className="h-3 w-3" />
                          Find open positions
                        </Button>
                      ) : null}
                      {budgetUsedElsewhere ? (
                        <div className="text-[11px] text-muted-foreground mt-0.5">
                          30 days used by another {CLIENT_SHORT[row.assignment.clientCategory] ?? ""} site this month
                        </div>
                      ) : null}
                      {row.planNote ? (
                        <button
                          type="button"
                          className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                          onClick={() => toggleExpanded(row.assignment.id)}
                        >
                          <Info className="h-3 w-3" />
                          {isOpen ? "Hide how this was split" : "How was this split?"}
                        </button>
                      ) : null}
                    </td>
                    <td className="p-2">{row.assignment.designation || "—"}</td>
                    <td className="p-2">
                      <PhaseBadge phase={phase} />
                    </td>
                    <td className="p-2 text-right tabular-nums">{row.metrics.staffBalanceMmConstruction.toFixed(2)}</td>
                    <td className="p-2 text-right tabular-nums">{row.metrics.staffBalanceMmDlp.toFixed(2)}</td>
                    <td className="p-2 text-right tabular-nums">{row.metrics.remainingConsMonths.toFixed(2)}</td>
                    <td className="p-2 text-right tabular-nums">{row.metrics.remainingDlpMonths.toFixed(2)}</td>
                    <td className="p-2 text-right tabular-nums">
                      {phase === "CONSTRUCTION" ? row.metrics.suggestedDaysConstruction.toFixed(1) : "—"}
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {phase === "DLP" ? row.metrics.suggestedDaysDlp.toFixed(1) : "—"}
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {(() => {
                        const loss = row.metrics.lossAmountConstruction + row.metrics.lossAmountDlp;
                        const lossMm = row.metrics.lossMmConstruction + row.metrics.lossMmDlp;
                        return loss > 0 ? (
                          <Badge variant="destructive" className="whitespace-nowrap">
                            {lossMm.toFixed(2)} MM · ₹{money(loss)}
                          </Badge>
                        ) : (
                          "—"
                        );
                      })()}
                    </td>
                    <td className="p-2 whitespace-nowrap tabular-nums">
                      <PlanDatesCell
                        row={row}
                        year={planYear ?? new Date().getFullYear()}
                        month={planMonth ?? new Date().getMonth() + 1}
                        onSave={planYear && planMonth ? onEditPlanDates : undefined}
                      />
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {readOnly ? (row.plannedDaysConstruction ? row.plannedDaysConstruction.toFixed(1) : "—") : <Input
                        type="number"
                        min="0"
                        max="31"
                        step="0.5"
                        defaultValue={row.plannedDaysConstruction || ""}
                        key={`${row.assignment.id}-cons-${row.plannedDaysConstruction}`}
                        // Not this project's phase this month — locked, unless an old value is there to clear.
                        disabled={consLocked && !row.plannedDaysConstruction}
                        title={consLocked ? "This project isn't in its Construction period this month" : undefined}
                        className={`h-7 w-20 text-right text-xs ml-auto ${consLocked && row.plannedDaysConstruction ? "border-destructive" : ""}`}
                        onBlur={(e) => {
                          const next = Number(e.target.value) || 0;
                          if (next !== row.plannedDaysConstruction) {
                            onEditPlanDay?.(row.assignment.id, "construction", next);
                          }
                        }}
                      />}
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {readOnly ? (row.plannedDaysDlp ? row.plannedDaysDlp.toFixed(1) : "—") : <Input
                        type="number"
                        min="0"
                        max="31"
                        step="0.5"
                        defaultValue={row.plannedDaysDlp || ""}
                        key={`${row.assignment.id}-dlp-${row.plannedDaysDlp}`}
                        disabled={dlpLocked && !row.plannedDaysDlp}
                        title={dlpLocked ? "This project isn't in its DLP period this month" : undefined}
                        className={`h-7 w-20 text-right text-xs ml-auto ${dlpLocked && row.plannedDaysDlp ? "border-destructive" : ""}`}
                        onBlur={(e) => {
                          const next = Number(e.target.value) || 0;
                          if (next !== row.plannedDaysDlp) onEditPlanDay?.(row.assignment.id, "dlp", next);
                        }}
                      />}
                    </td>
                    {showConfirmed ? (
                      <td className="p-2 text-center">
                        {readOnly ? (row.autoPlanned ? "No" : "Yes") : <input
                          type="checkbox"
                          checked={!row.autoPlanned}
                          disabled={Boolean(row.postedAt)}
                          onChange={(e) => onConfirmPlanDay?.(row.assignment.id, e.target.checked)}
                          title={
                            row.postedAt
                              ? "Posted to Used MM — undo the month's posting to unconfirm"
                              : "Lock this row so Generate/Refresh never rewrites it"
                          }
                          className="h-4 w-4"
                        />}
                        {row.postedAt ? (
                          <div className="mt-1">
                            <Badge variant="outline" className="whitespace-nowrap text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-400">
                              Posted {row.postedMm.toFixed(2)} MM
                            </Badge>
                          </div>
                        ) : null}
                      </td>
                    ) : null}
                    {showRowAction ? (
                      <td className="p-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="gap-1 h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                          title="Applies this row's recommended days (already fitted into this person's 30-day month across all their sites)"
                          onClick={() => applyRecommended(row)}
                        >
                          <Wand2 className="h-3.5 w-3.5" />
                          Use Suggested
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                  {isOpen ? (
                    <tr className="border-b border-border/10 last:border-0 bg-secondary/20">
                      <td colSpan={columnCount} className="px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                        {row.planNote}
                        {!readOnly && differsFromRecommendation ? (
                          <span className="block mt-1 text-amber-700 dark:text-amber-400">
                            Saved days ({row.plannedDaysConstruction.toFixed(1)} Constr. / {row.plannedDaysDlp.toFixed(1)} DLP)
                            differ from this recommendation ({row.recommendedDaysConstruction.toFixed(1)} /{" "}
                            {row.recommendedDaysDlp.toFixed(1)}) — use Generate / Refresh Plan or Use Suggested to apply it.
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
