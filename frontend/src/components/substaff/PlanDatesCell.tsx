import { useState } from "react";
import { Check, Pencil, RotateCcw } from "lucide-react";
import type { SubStaffPlanRow } from "@/lib/domain";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDayList, formatScheduleRange, parseDayList } from "@/lib/sub-staff-ui";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * A plan row's attendance dates. Shows the laid-out dates; clicking lets you pick any dates of the
 * month by hand — together or apart, e.g. 01, 10, 15, 20 — by clicking days or typing them (the
 * planned days become that many days, and the person's other sites move to the free days), or put the
 * row back on automatic dates.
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
  /** Days of the month; null = back to automatic dates. Omit to make it read-only. */
  onSave?: (assignmentId: string, days: number[] | null) => void;
}) {
  const daysInMonth = new Date(year, month, 0).getDate();
  const blanks = (new Date(year, month - 1, 1).getDay() + 6) % 7; // the week starts on Monday
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const phaseOver = row.metrics.currentPhase === "COMPLETED";
  const days = parseDayList(text, daysInMonth);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      const current = (row.schedule?.ranges ?? []).flatMap(({ from, to }) => {
        const start = new Date(from).getUTCDate();
        return Array.from({ length: new Date(to).getUTCDate() - start + 1 }, (_, i) => start + i);
      });
      setText(formatDayList(current));
    }
    setOpen(next);
  };
  const toggleDay = (day: number) => {
    const current = days ?? [];
    setText(formatDayList(current.includes(day) ? current.filter((d) => d !== day) : [...current, day]));
  };
  const save = (value: number[] | null) => {
    onSave?.(row.assignment.id, value);
    setOpen(false);
  };

  const label = row.schedule ? formatScheduleRange(row.schedule) : "";

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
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
        >
          <span
            className={`max-w-[160px] whitespace-normal ${row.schedule?.overlap ? "text-destructive font-medium" : row.schedule?.manual ? "font-medium" : ""}`}
          >
            {label || <span className="text-muted-foreground">—</span>}
          </span>
          {row.schedule?.manual ? <span className="text-[10px] text-muted-foreground">(set)</span> : null}
          {onSave && !phaseOver ? <Pencil className="h-3 w-3 shrink-0 opacity-40 group-hover:opacity-100" /> : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-3 space-y-2 text-xs">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. 01, 10, 15-20"
          aria-label="Dates of the month"
          aria-invalid={!days}
          className={`w-full px-2 py-1 rounded bg-secondary/50 border ${days ? "border-border/50" : "border-destructive"}`}
        />
        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((d) => (
            <span key={d} className="text-[10px] text-muted-foreground">
              {d}
            </span>
          ))}
          {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
            const selected = days?.includes(day) ?? false;
            return (
              <button
                key={day}
                type="button"
                aria-pressed={selected}
                disabled={!days}
                style={day === 1 ? { gridColumnStart: blanks + 1 } : undefined}
                className={`rounded py-1 tabular-nums ${selected ? "bg-primary text-primary-foreground" : "hover:bg-secondary"}`}
                onClick={() => toggleDay(day)}
              >
                {day}
              </button>
            );
          })}
        </div>
        <p className={days ? "text-muted-foreground" : "text-destructive"}>
          {days ? "Planned days will become the number of dates picked." : `Use dates 1–${daysInMonth}, like 01, 10, 15-20`}
        </p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!days?.length}
            className="inline-flex items-center gap-1 rounded px-2 py-1 bg-primary text-primary-foreground disabled:opacity-50"
            onClick={() => save(days)}
          >
            <Check className="h-3 w-3" /> Save {days?.length ?? 0} day(s)
          </button>
          <button
            type="button"
            disabled={!days || days.length === 0}
            className="rounded px-2 py-1 border border-border/50 hover:bg-secondary/50 disabled:opacity-50"
            onClick={() => setText("")}
          >
            Clear
          </button>
          {row.schedule?.manual ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded px-2 py-1 border border-border/50 hover:bg-secondary/50"
              title="Go back to automatic dates"
              onClick={() => save(null)}
            >
              <RotateCcw className="h-3 w-3" /> Auto
            </button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
