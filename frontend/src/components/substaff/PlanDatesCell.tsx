import { useState } from "react";
import { Check, Pencil, RotateCcw, X } from "lucide-react";
import type { SubStaffPlanRow } from "@/lib/domain";
import { formatScheduleRange } from "@/lib/sub-staff-ui";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A plan row's attendance dates. Shows the laid-out dates; clicking lets you set a start and end by
 * hand (the planned days become that many days, and the person's other sites move to the free days),
 * or put the row back on automatic dates.
 */
export function PlanDatesCell({
  row,
  year,
  month,
  onSave
}: {
  row: SubStaffPlanRow;
  year: number;
  month: number;
  /** from/to are days of the month; null/null = back to automatic dates. Omit to make it read-only. */
  onSave?: (assignmentId: string, from: number | null, to: number | null) => void;
}) {
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDay = (iso?: string) => (iso ? new Date(iso).getUTCDate() : 1);
  const [editing, setEditing] = useState(false);
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(1);
  const phaseOver = row.metrics.currentPhase === "COMPLETED";

  const label = row.schedule ? formatScheduleRange(row.schedule) : "";
  const dateValue = (day: number) => `${year}-${pad(month)}-${pad(day)}`;
  const minDate = dateValue(1);
  const maxDate = dateValue(daysInMonth);

  if (editing && onSave) {
    return (
      <div className="flex flex-col gap-1 min-w-[150px]">
        <input
          type="date"
          value={dateValue(from)}
          min={minDate}
          max={maxDate}
          onChange={(e) => e.target.value && setFrom(Number(e.target.value.slice(8, 10)))}
          className="px-1 py-0.5 rounded bg-secondary/50 border border-border/50 text-[11px]"
        />
        <input
          type="date"
          value={dateValue(to)}
          min={minDate}
          max={maxDate}
          onChange={(e) => e.target.value && setTo(Number(e.target.value.slice(8, 10)))}
          className="px-1 py-0.5 rounded bg-secondary/50 border border-border/50 text-[11px]"
        />
        <div className="flex items-center gap-1 text-[11px]">
          <button
            type="button"
            disabled={from > to}
            className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 bg-primary text-primary-foreground disabled:opacity-50"
            title={from > to ? "The start must be on or before the end" : `Set ${to - from + 1} day(s)`}
            onClick={() => {
              onSave(row.assignment.id, from, to);
              setEditing(false);
            }}
          >
            <Check className="h-3 w-3" /> {Math.max(0, to - from + 1)}d
          </button>
          {row.schedule?.manual ? (
            <button
              type="button"
              className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 border border-border/50 hover:bg-secondary/50"
              title="Go back to automatic dates"
              onClick={() => {
                onSave(row.assignment.id, null, null);
                setEditing(false);
              }}
            >
              <RotateCcw className="h-3 w-3" /> Auto
            </button>
          ) : null}
          <button
            type="button"
            className="inline-flex items-center rounded px-1 py-0.5 hover:bg-secondary/50"
            title="Cancel"
            onClick={() => setEditing(false)}
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={!onSave || phaseOver}
      className="group inline-flex items-center gap-1 text-left disabled:cursor-default"
      title={
        phaseOver
          ? "Project period is over this month"
          : row.schedule?.overlap
            ? "These dates clash with another of this person's sites (or didn't fit the month) — click to change"
            : onSave
              ? `${row.schedule?.days ?? 0} calendar day(s)${row.schedule?.manual ? ", set by hand" : ""} — click to set the dates`
              : undefined
      }
      onClick={() => {
        const ranges = row.schedule?.ranges ?? [];
        const start = firstDay(ranges[0]?.from);
        const end = ranges.length ? firstDay(ranges[ranges.length - 1].to) : Math.min(daysInMonth, start + Math.max(0, Math.round(row.plannedDaysConstruction + row.plannedDaysDlp) - 1));
        setFrom(start);
        setTo(Math.max(start, end));
        setEditing(true);
      }}
    >
      <span className={row.schedule?.overlap ? "text-destructive font-medium" : row.schedule?.manual ? "font-medium" : ""}>
        {label || <span className="text-muted-foreground">—</span>}
      </span>
      {row.schedule?.manual ? <span className="text-[10px] text-muted-foreground">(set)</span> : null}
      {onSave && !phaseOver ? <Pencil className="h-3 w-3 opacity-40 group-hover:opacity-100" /> : null}
    </button>
  );
}
