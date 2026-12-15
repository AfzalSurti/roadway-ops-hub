import type { QueryClient } from "@tanstack/react-query";
import type { SubStaffAssignment } from "@/lib/domain";

export function toMonthInput(value: string | null) {
  return value ? value.slice(0, 7) : "";
}

export function toDateInput(value: string | null) {
  return value ? value.slice(0, 10) : "";
}

export function mostCommon(values: string[]) {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

/** Everything that shows staff/plan numbers — refreshed after any billing or record change. */
export function invalidateSubStaffViews(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["sub-staff-assignments"] }),
    queryClient.invalidateQueries({ queryKey: ["sub-staff-plan"] }),
    queryClient.invalidateQueries({ queryKey: ["sub-staff-project-periods"] }),
    queryClient.invalidateQueries({ queryKey: ["sub-staff-project-profile"] }),
    queryClient.invalidateQueries({ queryKey: ["sub-staff-profile"] }),
    queryClient.invalidateQueries({ queryKey: ["sub-staff-options"] }),
    queryClient.invalidateQueries({ queryKey: ["sub-staff-clashes"] }),
    queryClient.invalidateQueries({ queryKey: ["tpi-roster"] })
  ]);
}

/** True for placeholder rows ("TO BE NAME", "TBD", "Vacant") — a vacancy, not a person. */
export function isOpenSlotName(staffName: string) {
  const name = staffName.trim().toLowerCase();
  return name.includes("to be name") || name.includes("tbd") || name === "vacant";
}

/**
 * A person's still-unused MM split by side — what whoever takes over their position inherits. Same
 * rule as the server: Used MM comes out of Construction (+ its EOT) first, then DLP (+ its EOT).
 */
export function remainingMmBySide(row: {
  mmConstruction: number;
  mmDlp: number;
  mmEot: number;
  mmEotConstruction?: number;
  mmEotDlp?: number;
  eotAppliesTo: string;
  totalMm: number;
  usedMm: number;
}) {
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const hasSplit = (row.mmEotConstruction || 0) + (row.mmEotDlp || 0) > 0;
  const eotC = hasSplit ? row.mmEotConstruction || 0 : row.eotAppliesTo === "CONSTRUCTION" ? row.mmEot || 0 : 0;
  const eotD = hasSplit ? row.mmEotDlp || 0 : row.eotAppliesTo === "CONSTRUCTION" ? 0 : row.mmEot || 0;
  const consTotal = (row.mmConstruction || 0) + eotC;
  const dlpTotal = (row.mmDlp || 0) + eotD;
  if (consTotal + dlpTotal <= 0) return { construction: 0, dlp: 0, unsplit: Math.max(0, r2(row.totalMm - row.usedMm)) };
  return {
    construction: Math.max(0, r2(consTotal - row.usedMm)),
    dlp: Math.max(0, r2(dlpTotal - Math.max(0, row.usedMm - consTotal))),
    unsplit: 0
  };
}

/** "01–08 Dec", or "07–09, 17–23 Nov" when hand-set dates split the month (stored at noon UTC). */
export function formatScheduleRange(schedule: { ranges: Array<{ from: string; to: string }> } | null) {
  if (!schedule || schedule.ranges.length === 0) return "";
  const d = (x: Date) => String(x.getUTCDate()).padStart(2, "0");
  const parts = schedule.ranges.map(({ from, to }) => {
    const f = new Date(from);
    const t = new Date(to);
    return f.getTime() === t.getTime() ? d(f) : `${d(f)}–${d(t)}`;
  });
  const month = new Date(schedule.ranges[schedule.ranges.length - 1].to).toLocaleDateString("en-IN", {
    month: "short",
    timeZone: "UTC"
  });
  return `${parts.join(", ")} ${month}`;
}

/** Days of the month as text: [1, 10, 11, 12, 20] -> "01, 10-12, 20". */
export function formatDayList(days: number[]) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const runs: Array<[number, number]> = [];
  for (const d of [...days].sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && d === last[1] + 1) last[1] = d;
    else runs.push([d, d]);
  }
  return runs.map(([from, to]) => (from === to ? pad(from) : `${pad(from)}-${pad(to)}`)).join(", ");
}

/** Reads typed dates like "01, 10, 15-20" into days of the month; null when something isn't a valid day. */
export function parseDayList(text: string, daysInMonth: number) {
  const days = new Set<number>();
  for (const part of text.replace(/\s*[-–]\s*/g, "-").split(/[,\s]+/).filter(Boolean)) {
    const match = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(part);
    if (!match) return null;
    const from = Number(match[1]);
    const to = Number(match[2] ?? match[1]);
    if (from < 1 || to > daysInMonth || from > to) return null;
    for (let d = from; d <= to; d += 1) days.add(d);
  }
  return [...days].sort((a, b) => a - b);
}

/**
 * Replace is offered for anyone active, and for someone who has Left with MM still unused until a
 * named person has actually taken over their position ("Replacement for <name>"). If an open
 * "TO BE NAME" slot was opened for them, Replace fills that slot instead of adding a second record.
 */
export function canReplaceStaff(entry: SubStaffAssignment, activeRows: SubStaffAssignment[]) {
  if (entry.status === "ACTIVE") return true;
  if (entry.totalMm - entry.usedMm <= 0.01) return false;
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const marker = `replacement for ${entry.staffName.trim().toLowerCase()}`;
  return !activeRows.some(
    (r) =>
      r.status === "ACTIVE" &&
      !isOpenSlotName(r.staffName) &&
      same(r.siteName, entry.siteName) &&
      same(r.designation, entry.designation) &&
      r.remark.trim().toLowerCase().startsWith(marker)
  );
}
