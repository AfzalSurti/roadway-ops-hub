import { createHash } from "node:crypto";
import { subStaffRepository } from "../repositories/sub-staff.repository.js";
import { projectRepository } from "../repositories/project.repository.js";
import { tpiStaffRepository } from "../repositories/tpi-staff.repository.js";
import { projectService } from "./project.service.js";
import { notFound, badRequest } from "../utils/errors.js";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import type { Prisma, SubStaffAssignmentStatus, SubStaffClientCategory, SubStaffEotAppliesTo } from "@prisma/client";

type AssignmentFields = {
  siteName?: string;
  projectId?: string | null;
  /** Optional, to set/correct the linked (or newly-created) project's number — nothing here is required. */
  projectNumber?: string;
  clientCategory?: SubStaffClientCategory;
  staffName?: string;
  designation?: string;
  coOrdinator?: string;
  rate?: number;
  constructionPeriodMonths?: number;
  dlpMonths?: number;
  eotMonths?: number;
  eotAppliesTo?: SubStaffEotAppliesTo;
  totalPeriodMonths?: number;
  startDate?: string | null;
  endDate?: string | null;
  lastBilledMonth?: string | null;
  lastBilledDate?: string | null;
  mmConstruction?: number;
  mmDlp?: number;
  mmEot?: number;
  mmEotConstruction?: number;
  mmEotDlp?: number;
  totalMm?: number;
  usedMm?: number;
  remark?: string;
  status?: SubStaffAssignmentStatus;
};

/** Matching key between roster names and staff-register names: case, extra spaces and dots ignored. */
export function normalizeStaffName(name: string) {
  return name.replace(/\./g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

function round2(value: number) {
  return Math.round((value || 0) * 100) / 100;
}

function parseDateField(value?: string | null) {
  if (value === undefined) return undefined;
  if (!value) return null;
  const date = new Date(value.includes("T") ? value : `${value}T12:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Adds a (possibly fractional) number of months to a date, anchored at noon UTC like the rest of this field. */
function addMonths(date: Date, months: number): Date {
  const whole = Math.round(months);
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + whole);
  return next;
}

/** startDate + totalPeriodMonths, when both are known — the default before any manual override. */
function defaultEndDate(startDate: Date | null | undefined, totalPeriodMonths: number | undefined) {
  if (!startDate || !totalPeriodMonths) return null;
  return addMonths(startDate, totalPeriodMonths);
}

const NUMERIC_FIELDS = [
  "rate",
  "constructionPeriodMonths",
  "dlpMonths",
  "eotMonths",
  "totalPeriodMonths",
  "mmConstruction",
  "mmDlp",
  "mmEot",
  "mmEotConstruction",
  "mmEotDlp",
  "totalMm",
  "usedMm"
] as const;

/**
 * A person's EOT MM is split between Construction and DLP. When either side is given, the total
 * (mmEot) follows from the two; when only a single EOT MM total comes in (older imports/forms), it all
 * goes to the side the project's EOT extends, as before.
 */
function resolveEotSplit(
  fields: AssignmentFields,
  existing?: { mmEotConstruction: number; mmEotDlp: number; eotAppliesTo: SubStaffEotAppliesTo }
): AssignmentFields {
  const out = { ...fields };
  if (fields.mmEotConstruction !== undefined || fields.mmEotDlp !== undefined) {
    const cons = Number(fields.mmEotConstruction ?? existing?.mmEotConstruction ?? 0) || 0;
    const dlp = Number(fields.mmEotDlp ?? existing?.mmEotDlp ?? 0) || 0;
    out.mmEotConstruction = cons;
    out.mmEotDlp = dlp;
    out.mmEot = round2(cons + dlp);
  } else if (fields.mmEot !== undefined) {
    const total = Number(fields.mmEot) || 0;
    const side = fields.eotAppliesTo ?? existing?.eotAppliesTo ?? "DLP";
    out.mmEotConstruction = side === "CONSTRUCTION" ? total : 0;
    out.mmEotDlp = side === "CONSTRUCTION" ? 0 : total;
  }
  return out;
}

/**
 * A person's still-unused MM split by side — what whoever takes over their position inherits. Used MM
 * is drawn from Construction (+ its EOT) first, the rest from DLP (+ its EOT), as in computeMetrics.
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
  const hasSplit = (row.mmEotConstruction || 0) + (row.mmEotDlp || 0) > 0;
  const eotC = hasSplit ? row.mmEotConstruction || 0 : row.eotAppliesTo === "CONSTRUCTION" ? row.mmEot || 0 : 0;
  const eotD = hasSplit ? row.mmEotDlp || 0 : row.eotAppliesTo === "CONSTRUCTION" ? 0 : row.mmEot || 0;
  const consTotal = (row.mmConstruction || 0) + eotC;
  const dlpTotal = (row.mmDlp || 0) + eotD;
  if (consTotal + dlpTotal <= 0) {
    // Only a total MM was ever entered — there's no side to split by.
    return { construction: 0, dlp: 0, unsplit: Math.max(0, round2((row.totalMm || 0) - (row.usedMm || 0))) };
  }
  const construction = Math.max(0, round2(consTotal - row.usedMm));
  const dlp = Math.max(0, round2(dlpTotal - Math.max(0, row.usedMm - consTotal)));
  return { construction, dlp, unsplit: 0 };
}

function normalizeNumbers(fields: AssignmentFields) {
  const out: Record<string, number> = {};
  for (const key of NUMERIC_FIELDS) {
    if (fields[key] !== undefined) out[key] = round2(Number(fields[key]) || 0);
  }
  return out;
}

/** Continuous (fractional) months between two dates — the client's own "TOTAL BILLING DONE" convention
 * from their NHAI-Morth register: (end − start) in days, divided by 365, times 12. */
function monthsBetween(start: Date, end: Date): number {
  const days = (end.getTime() - start.getTime()) / 86_400_000;
  return (days / 365) * 12;
}

/**
 * Links an assignment to a real Project record — reusing the main Projects service so a brand-new
 * project typed via "Other" shows up everywhere else in the app (Admin's Projects list, Financial,
 * Billing, …), not just here. An explicit projectId always wins; otherwise the typed name is matched
 * case-insensitively against existing projects, or a new one is created. A project number is only
 * ever set, never overwritten, since nothing here is required.
 */
async function resolveProject(
  projectId: string | null | undefined,
  siteName: string | undefined,
  projectNumber: string | undefined
): Promise<{ id: string; name: string } | null> {
  const trimmedNumber = projectNumber?.trim() || undefined;

  if (projectId) {
    const project = await projectRepository.findById(projectId);
    if (!project) return null;
    if (trimmedNumber && !project.projectNumber) {
      const updated = await projectService.update(project.id, { projectNumber: trimmedNumber });
      return { id: updated.id, name: updated.name };
    }
    return { id: project.id, name: project.name };
  }

  const trimmedName = siteName?.trim();
  if (!trimmedName) return null;

  const existing = await projectRepository.findByNameCaseInsensitive(trimmedName);
  if (existing) {
    if (trimmedNumber && !existing.projectNumber) {
      const updated = await projectService.update(existing.id, { projectNumber: trimmedNumber });
      return { id: updated.id, name: updated.name };
    }
    return { id: existing.id, name: existing.name };
  }

  const created = await projectService.create({ name: trimmedName, projectNumber: trimmedNumber });
  return { id: created.id, name: created.name };
}

// A seed of the client's known designations, merged with whatever's actually in use — so the
// dropdown always covers the common ones even before any data exists, and grows as new ones are typed.
const DESIGNATION_SEED = [
  "CAD Expert",
  "Horticulture Expert",
  "Highway Design Engineer",
  "Bridge Design Engineer",
  "Environment Engineer",
  "Toll Expert",
  "Electrical Engineer",
  "Road and Safety Expert",
  "HTMS/Toll Expert",
  "Accountant",
  "Accountant Cum Cashier",
  "Office Manager",
  "QS",
  "AHE"
];

// These back-office roles are legitimately full-time on every project they're assigned to for as long
// as it runs — being listed on several projects at once is normal for them, not a scheduling clash, and
// their days aren't split/capped across projects the way a technical expert's are.
const FULL_TIME_DESIGNATIONS = new Set(["office manager", "accountant", "accountant cum cashier"]);

function isFullTimeDesignation(designation: string): boolean {
  return FULL_TIME_DESIGNATIONS.has(designation.trim().toLowerCase());
}

/** Which contract window the project is in for planning purposes — never both in the same month. */
export type SubStaffPhase = "CONSTRUCTION" | "DLP" | "COMPLETED";

export type AssignmentMetrics = {
  /** CONSTRUCTION while billed time (Start Date -> Last Billed Date) is under the Construction period
   * (+ EOT if it extends Construction); DLP once past it; COMPLETED once the DLP window (+ EOT) is used
   * up too. Attendance is only ever planned for this one phase in a given month. */
  currentPhase: SubStaffPhase;
  /** Remaining months of the current phase only — the deadline that phase's balance MM must be used by. */
  phaseRemainingMonths: number;
  balanceMm: number;
  /** Months of billing actually recorded so far — from Start Date to Last Billed Date (never "today"
   * or End Date), the client's own "TOTAL BILLING DONE" figure. */
  billedMonthsTotal: number;
  /** Months of the project completed before the planned month starts — the billed months, or, when
   * planning a month further ahead than the last bill, the calendar time up to that month. This is
   * what decides the month's phase and the remaining months. */
  elapsedMonthsForMonth: number;
  /** Sum of the two phases below — used for cross-project priority (whichever project finishes soonest). */
  totalRemainingMonths: number;
  /** Sum of the two phases below — the figure the monthly planner actually allocates against. */
  suggestedDaysPerMonth: number;
  remainingConsMonths: number;
  /** DLP + EOT combined — EOT doesn't get its own column, but its time must still count somewhere. */
  remainingDlpMonths: number;
  staffBalanceMmConstruction: number;
  staffBalanceMmDlp: number;
  suggestedDaysConstruction: number;
  suggestedDaysDlp: number;
  /** MM contracted for this person, for this phase, beyond what the project's own remaining calendar
   * time could ever absorb (at the natural 1 MM = 1 month cap) — i.e. MM that can never actually be
   * billed before the project's time runs out. 0 when the phase still has enough time left. */
  lossMmConstruction: number;
  lossMmDlp: number;
  /** The above, priced at this assignment's own rate — a concrete rupee figure for "unusable" MM. */
  lossAmountConstruction: number;
  lossAmountDlp: number;
};

/**
 * Verified against the client's real "NHAI-Morth" register (its "Project Billed/Remaining CONS./DLP"
 * and "Staff MM Remaining Construction/DLP" columns), reverse-engineered from live formulas and real
 * rows:
 *
 * - The PROJECT's phase (how much of the Construction/DLP calendar window is used up) is driven by
 *   billed TIME, not MM: months from Start Date to Last Billed Date, compared against the Construction
 *   Period, with any excess counted into the DLP window. This never uses "today" or the End Date — a
 *   project's phase only moves when a bill is actually recorded against it.
 * - The STAFF's balance is driven by MM, not time: Used MM is drawn down against the Construction MM
 *   contract first; only MM used beyond that contract counts against the DLP (+ EOT) MM contract. A
 *   phase's balance can go negative (over budget) — that's a real signal in their sheet, not an error,
 *   so it's never floored to 0 here.
 */
export function computeMetrics(
  assignment: {
    startDate: Date | null;
    endDate: Date | null;
    lastBilledDate: Date | null;
    constructionPeriodMonths: number;
    dlpMonths: number;
    eotMonths: number;
    eotAppliesTo: "CONSTRUCTION" | "DLP";
    totalPeriodMonths: number;
    mmConstruction: number;
    mmDlp: number;
    mmEot: number;
    mmEotConstruction?: number;
    mmEotDlp?: number;
    totalMm: number;
    usedMm: number;
    rate: number;
  },
  asOf: Date = new Date()
): AssignmentMetrics {
  const balanceMm = round2(assignment.totalMm - assignment.usedMm);

  const billedMonthsTotal =
    assignment.startDate && assignment.lastBilledDate
      ? Math.max(0, monthsBetween(assignment.startDate, assignment.lastBilledDate))
      : 0;

  // Extension of Time extends whichever window the contract says — Construction or DLP — instead of
  // always folding into DLP.
  const eotOnConstruction = assignment.eotAppliesTo === "CONSTRUCTION";
  const constructionPeriodMonths = (assignment.constructionPeriodMonths || 0) + (eotOnConstruction ? assignment.eotMonths || 0 : 0);
  const dlpWindowMonths = (assignment.dlpMonths || 0) + (eotOnConstruction ? 0 : assignment.eotMonths || 0);

  // The phase belongs to the month being planned: by the start of that month at least the billed time
  // has passed — and, when planning further ahead than the last bill, the calendar time up to the
  // month's start. For the month right after the last bill both are the same (e.g. last bill 31 Oct
  // -> November is decided by Start Date -> 31 Oct).
  const monthStart = new Date(Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), 1, 12, 0, 0));
  const dayBeforeMonth = new Date(monthStart.getTime() - 86_400_000);
  const calendarElapsed =
    assignment.startDate && assignment.lastBilledDate ? Math.max(0, monthsBetween(assignment.startDate, dayBeforeMonth)) : 0;
  const elapsedMonths = Math.max(billedMonthsTotal, calendarElapsed);
  const billedConsMonths = Math.min(elapsedMonths, constructionPeriodMonths);
  const billedDlpMonths = Math.max(0, elapsedMonths - constructionPeriodMonths);
  const remainingConsMonths = round2(constructionPeriodMonths - billedConsMonths);
  // Never negative: billing past the end of the DLP window just means the project is completed.
  const remainingDlpMonths = Math.max(0, round2(dlpWindowMonths - billedDlpMonths));

  // The person's own EOT MM is split Construction / DLP. (A record with only an unsplit total falls
  // back to the project's EOT side, as before.)
  const hasSplit = (assignment.mmEotConstruction || 0) + (assignment.mmEotDlp || 0) > 0;
  const eotMmConstruction = hasSplit ? assignment.mmEotConstruction || 0 : eotOnConstruction ? assignment.mmEot || 0 : 0;
  const eotMmDlp = hasSplit ? assignment.mmEotDlp || 0 : eotOnConstruction ? 0 : assignment.mmEot || 0;
  let mmConstructionTotal = (assignment.mmConstruction || 0) + eotMmConstruction;
  let mmDlpTotal = (assignment.mmDlp || 0) + eotMmDlp;
  // Only a Total MM entered (no Construction / DLP split, e.g. an open slot carrying a leftover
  // balance): count it on the side the project is in now, so its days aren't stuck at 0.
  if (mmConstructionTotal + mmDlpTotal <= 0 && (assignment.totalMm || 0) > 0) {
    if (billedMonthsTotal < constructionPeriodMonths || constructionPeriodMonths + dlpWindowMonths <= 0) {
      mmConstructionTotal = assignment.totalMm;
    } else {
      mmDlpTotal = assignment.totalMm;
    }
  }
  const usedMmDlp = Math.max(0, assignment.usedMm - mmConstructionTotal);
  const rawStaffBalanceMmConstruction = round2(mmConstructionTotal - assignment.usedMm);
  const staffBalanceMmDlp = round2(mmDlpTotal - usedMmDlp);
  // Once Construction's own calendar time is used up, its MM balance is no longer "live" — whatever's
  // left (or overspent) there is already folded into the DLP side above, so showing a lingering
  // negative number here would just be confusing noise.
  const staffBalanceMmConstruction = remainingConsMonths > 0 ? rawStaffBalanceMmConstruction : 0;

  // The project is in exactly one phase at a time — Construction until its billed time passes the
  // Construction period, then DLP — so attendance is only ever suggested for that phase, never split.
  const hasPeriodData = constructionPeriodMonths + dlpWindowMonths > 0;
  const currentPhase: SubStaffPhase = !hasPeriodData
    ? "CONSTRUCTION"
    : elapsedMonths < constructionPeriodMonths
      ? "CONSTRUCTION"
      : remainingDlpMonths > 0
        ? "DLP"
        : "COMPLETED";
  const phaseRemainingMonths =
    currentPhase === "CONSTRUCTION" ? remainingConsMonths : currentPhase === "DLP" ? remainingDlpMonths : 0;

  // A single project can never need more than a 30-day month of attendance — cap the displayed
  // suggestion at that physical ceiling rather than showing an implausible "110 days/month".
  const paceDays = (balance: number, months: number) =>
    months > 0 ? Math.max(0, Math.min(30, round2((balance / months) * 30))) : 0;
  let suggestedDaysConstruction =
    currentPhase === "CONSTRUCTION" ? paceDays(staffBalanceMmConstruction, remainingConsMonths) : 0;
  const suggestedDaysDlp = currentPhase === "DLP" ? paceDays(staffBalanceMmDlp, remainingDlpMonths) : 0;

  // If the staff's own contracted MM for a phase is more than the phase's remaining calendar time could
  // ever absorb (at the natural 1 MM = 1 month cap), that excess can never actually be billed before the
  // project's time runs out — flagged here as a concrete, priced "loss" rather than just an oversized
  // suggested-days number.
  const lossMmConstruction =
    remainingConsMonths > 0 ? round2(Math.max(0, rawStaffBalanceMmConstruction - remainingConsMonths)) : 0;
  const lossMmDlp = remainingDlpMonths > 0 ? round2(Math.max(0, staffBalanceMmDlp - remainingDlpMonths)) : 0;
  const lossAmountConstruction = round2(lossMmConstruction * (assignment.rate || 0));
  const lossAmountDlp = round2(lossMmDlp * (assignment.rate || 0));

  const totalRemainingMonths = round2(remainingConsMonths + remainingDlpMonths);
  // Older records with no Construction/DLP period filled in at all but still an unclaimed balance — fall
  // back to the old whole-period estimate (as Construction) so the balance isn't stranded at 0 forever.
  if (!hasPeriodData && balanceMm > 0) {
    const effectiveEndDate = assignment.endDate ?? defaultEndDate(assignment.startDate, assignment.totalPeriodMonths);
    const fallbackRemaining = effectiveEndDate ? Math.max(0, monthsBetween(asOf, effectiveEndDate)) : 0;
    suggestedDaysConstruction = fallbackRemaining > 0 ? Math.min(30, round2((balanceMm / fallbackRemaining) * 30)) : 30;
  }
  const suggestedDaysPerMonth = round2(suggestedDaysConstruction + suggestedDaysDlp);

  return {
    currentPhase,
    phaseRemainingMonths: round2(phaseRemainingMonths),
    balanceMm,
    billedMonthsTotal: round2(billedMonthsTotal),
    elapsedMonthsForMonth: round2(elapsedMonths),
    totalRemainingMonths,
    suggestedDaysPerMonth,
    remainingConsMonths,
    remainingDlpMonths,
    staffBalanceMmConstruction,
    staffBalanceMmDlp,
    suggestedDaysConstruction,
    suggestedDaysDlp,
    lossMmConstruction,
    lossMmDlp,
    lossAmountConstruction,
    lossAmountDlp
  };
}

type PlanSourceRow = Parameters<typeof computeMetrics>[0] & {
  id: string;
  clientCategory?: string;
  siteName: string;
  staffName: string;
  designation: string;
  inputPlans: Array<{ year: number; month: number; plannedDaysConstruction: number; plannedDaysDlp: number; autoPlanned: boolean }>;
};

export type PlanAllocation = {
  plannedDaysConstruction: number;
  plannedDaysDlp: number;
  /** A confirmed row whose saved days are split across both phases — Generate rewrites it into one. */
  needsPhaseFix?: boolean;
  /** Plain-language "how these days were worked out" for this row — phase, pace and priority. */
  note: string;
  /** 1-based position in this person's priority order this month; null when not competing for days. */
  priorityRank: number | null;
  locked: boolean;
};

function fmtDate(date: Date | null) {
  if (!date) return "—";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

function fmtMoney(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value || 0);
}

const PHASE_LABEL: Record<SubStaffPhase, string> = {
  CONSTRUCTION: "Construction",
  DLP: "DLP",
  COMPLETED: "Completed"
};

/** Puts a month's total days into the one phase the project is in. A Completed project has no phase
 * left, so its days stay exactly as saved (nothing to move them into). */
function phaseOnly(
  phase: SubStaffPhase,
  days: number,
  existing: { plannedDaysConstruction: number; plannedDaysDlp: number }
) {
  if (phase === "CONSTRUCTION") return { plannedDaysConstruction: round2(days), plannedDaysDlp: 0 };
  if (phase === "DLP") return { plannedDaysConstruction: 0, plannedDaysDlp: round2(days) };
  return { plannedDaysConstruction: existing.plannedDaysConstruction, plannedDaysDlp: existing.plannedDaysDlp };
}

const CLIENT_LABEL: Record<string, string> = { MORTH: "MORTH", NHAI: "NHAI", NH_DIVISION: "NH Division", OTHER: "Other" };

/** Why this project is in the phase it's in — the Start Date -> Last Billed Date calculation spelled out. */
function describePhase(row: PlanSourceRow, metrics: AssignmentMetrics) {
  const eotOnConstruction = row.eotAppliesTo === "CONSTRUCTION";
  const consWindow = (row.constructionPeriodMonths || 0) + (eotOnConstruction ? row.eotMonths || 0 : 0);
  const dlpWindow = (row.dlpMonths || 0) + (eotOnConstruction ? 0 : row.eotMonths || 0);
  const billedBasis = row.startDate
    ? row.lastBilledDate
      ? metrics.elapsedMonthsForMonth > metrics.billedMonthsTotal + 0.01
        ? `${metrics.elapsedMonthsForMonth.toFixed(2)} months completed by the start of this month (start ${fmtDate(row.startDate)}; last bill ${fmtDate(row.lastBilledDate)} = ${metrics.billedMonthsTotal.toFixed(2)} months billed, plus the months since)`
        : `${metrics.billedMonthsTotal.toFixed(2)} months billed (start ${fmtDate(row.startDate)} → last bill ${fmtDate(row.lastBilledDate)})`
      : `0 months billed (start ${fmtDate(row.startDate)}, no Last Billed Date yet)`
    : "0 months billed (no Start Date entered)";
  const eotNote = row.eotMonths ? ` incl. ${row.eotMonths} months EOT` : "";
  if (consWindow + dlpWindow <= 0) {
    return "No Construction/DLP period entered for this project — planned as Construction from the End Date. Fill in the periods under Project Periods for an exact phase.";
  }
  if (metrics.currentPhase === "CONSTRUCTION") {
    return `In Construction period: ${billedBasis} of ${consWindow.toFixed(2)} Construction months${eotOnConstruction ? eotNote : ""} — ${metrics.remainingConsMonths.toFixed(2)} months left, so only Construction days are planned.`;
  }
  if (metrics.currentPhase === "DLP") {
    return `In DLP period: ${billedBasis} is past the ${consWindow.toFixed(2)}-month Construction period, ${metrics.remainingDlpMonths.toFixed(2)} of ${dlpWindow.toFixed(2)} DLP months${eotOnConstruction ? "" : eotNote} left, so only DLP days are planned.`;
  }
  return `Completed: ${billedBasis} covers the full ${consWindow.toFixed(2)} Construction + ${dlpWindow.toFixed(2)} DLP months. If an EOT was granted, add it under Project Periods to reopen it.`;
}

/**
 * Splits one person's 30-day month across every site they're on. Each project contributes days only
 * for the phase it's currently in (Construction or DLP, never both). Rows the user already confirmed
 * keep their numbers and still count against the 30 days; full-time back-office roles get their own
 * days independently. The rest compete for what's left in priority order: the site whose current
 * phase ends soonest first (its balance MM is the most at risk of going unused), then the higher rate,
 * then the bigger balance MM. Each gets the pace its balance needs (balance MM / months left x 30).
 */
export function allocatePersonMonth(group: PlanSourceRow[], year: number, month: number, asOf: Date) {
  const result = new Map<string, PlanAllocation>();
  const entries = group.map((row) => ({
    row,
    metrics: computeMetrics(row, asOf),
    existing: row.inputPlans.find((p) => p.year === year && p.month === month)
  }));

  let budget = 30;
  for (const { row, metrics, existing } of entries) {
    if (!existing || existing.autoPlanned) continue;
    const days = round2(existing.plannedDaysConstruction + existing.plannedDaysDlp);
    if (!isFullTimeDesignation(row.designation)) budget = round2(Math.max(0, budget - days));
    // Confirmed days are kept, but always in this month's phase only — an older Construction + DLP
    // split for the same month is folded into the one phase the project is actually in.
    const normalized = phaseOnly(metrics.currentPhase, days, existing);
    const wasSplit =
      normalized.plannedDaysConstruction !== existing.plannedDaysConstruction ||
      normalized.plannedDaysDlp !== existing.plannedDaysDlp;
    result.set(row.id, {
      ...normalized,
      note: `${describePhase(row, metrics)} Confirmed by you at ${days.toFixed(1)} day(s) — locked, and counted against this person's 30-day month.${wasSplit ? ` These days were split between Construction and DLP; they are all moved to ${PHASE_LABEL[metrics.currentPhase]} on the next Generate / Refresh Plan.` : ""}`,
      priorityRank: null,
      locked: true,
      needsPhaseFix: wasSplit
    });
  }

  const phaseDays = (metrics: AssignmentMetrics, days: number) =>
    metrics.currentPhase === "DLP"
      ? { plannedDaysConstruction: 0, plannedDaysDlp: round2(days) }
      : { plannedDaysConstruction: round2(days), plannedDaysDlp: 0 };

  const paceText = (metrics: AssignmentMetrics) => {
    if (metrics.phaseRemainingMonths <= 0) return "";
    const balance = metrics.currentPhase === "DLP" ? metrics.staffBalanceMmDlp : metrics.staffBalanceMmConstruction;
    return ` Staff balance ${balance.toFixed(2)} MM ÷ ${metrics.phaseRemainingMonths.toFixed(2)} months left × 30 = ${metrics.suggestedDaysPerMonth.toFixed(1)} days/month needed${metrics.suggestedDaysPerMonth >= 30 ? " (capped at 30)" : ""}.`;
  };

  const open = entries.filter(({ row }) => !result.has(row.id));

  for (const { row, metrics } of open.filter((e) => isFullTimeDesignation(e.row.designation))) {
    const days = metrics.currentPhase === "COMPLETED" ? 0 : Math.min(metrics.suggestedDaysPerMonth, 30);
    result.set(row.id, {
      ...phaseDays(metrics, days),
      note: `${describePhase(row, metrics)}${metrics.currentPhase === "COMPLETED" ? "" : paceText(metrics)} ${row.designation} is a full-time role on every site, so it isn't shared out of the 30 days.`,
      priorityRank: null,
      locked: false
    });
  }

  const competing = open
    .filter((e) => !isFullTimeDesignation(e.row.designation))
    .filter((e) => e.metrics.currentPhase !== "COMPLETED" && e.metrics.suggestedDaysPerMonth > 0)
    .sort((a, b) => {
      if (a.metrics.phaseRemainingMonths !== b.metrics.phaseRemainingMonths) {
        return a.metrics.phaseRemainingMonths - b.metrics.phaseRemainingMonths;
      }
      if (a.row.rate !== b.row.rate) return b.row.rate - a.row.rate;
      return b.metrics.balanceMm - a.metrics.balanceMm;
    });

  const takenBy: string[] = [];
  competing.forEach(({ row, metrics }, index) => {
    const ideal = Math.min(metrics.suggestedDaysPerMonth, 30);
    const allocated = round2(Math.max(0, Math.min(ideal, budget)));
    const budgetBefore = budget;
    budget = round2(Math.max(0, budget - allocated));
    let priorityText = "";
    if (competing.length > 1 || budgetBefore < 30) {
      priorityText =
        ` Priority ${index + 1} of ${competing.length} among this person's ${CLIENT_LABEL[row.clientCategory ?? "OTHER"] ?? ""} sites this month ` +
        `(sites whose current phase ends soonest go first, then higher rate — this one: ${metrics.phaseRemainingMonths.toFixed(2)} months left, rate ₹${fmtMoney(row.rate)}).`;
    }
    const outcome =
      allocated >= ideal
        ? ` → ${allocated.toFixed(1)} ${PHASE_LABEL[metrics.currentPhase]} day(s) planned.`
        : ` → only ${allocated.toFixed(1)} of ${ideal.toFixed(1)} day(s) fit; the rest of the 30-day month already went to ${takenBy.length ? takenBy.join(", ") : "confirmed rows"}.`;
    result.set(row.id, {
      ...phaseDays(metrics, allocated),
      note: `${describePhase(row, metrics)}${paceText(metrics)}${priorityText}${outcome}`,
      priorityRank: index + 1,
      locked: false
    });
    if (allocated > 0) takenBy.push(`${row.siteName} (${allocated.toFixed(1)}d)`);
  });

  for (const { row, metrics } of open) {
    if (result.has(row.id)) continue;
    const reason =
      metrics.currentPhase === "COMPLETED"
        ? ""
        : ` No ${PHASE_LABEL[metrics.currentPhase]} balance MM left for this person here, so no days are needed.`;
    result.set(row.id, {
      plannedDaysConstruction: 0,
      plannedDaysDlp: 0,
      note: `${describePhase(row, metrics)}${reason}`,
      priorityRank: null,
      locked: false
    });
  }

  return result;
}

export type PlanSchedule = {
  /** One or more date ranges (ISO, noon UTC) — more than one when days set by hand split the month. */
  ranges: Array<{ from: string; to: string }>;
  days: number;
  /** Dates set by hand rather than laid out automatically. */
  manual: boolean;
  /** Hand-set dates that clash with another of this person's sites, or days that didn't fit the month. */
  overlap: boolean;
};

/**
 * Turns one person's planned days for the month into actual calendar dates. Dates set by hand stay
 * as set; every other site is laid out on the remaining free days, one after another from the 1st,
 * confirmed rows first then the planner's priority. Fractional days are rounded on the running total,
 * so the dates add up without drifting. Full-time roles are on every site for their days, so each of
 * those starts on the 1st.
 */
export function buildSchedule(
  rows: Array<{
    id: string;
    days: number;
    priorityRank: number | null;
    locked: boolean;
    fullTime: boolean;
    siteName: string;
    manualFrom?: number | null;
    manualTo?: number | null;
  }>,
  year: number,
  month: number
) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const iso = (day: number) => new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).toISOString();
  const toRanges = (days: number[]) => {
    const ranges: Array<{ from: string; to: string }> = [];
    let start = -1;
    let prev = -1;
    for (const d of [...days].sort((x, y) => x - y)) {
      if (start === -1) start = d;
      else if (d !== prev + 1) {
        ranges.push({ from: iso(start), to: iso(prev) });
        start = d;
      }
      prev = d;
    }
    if (start !== -1) ranges.push({ from: iso(start), to: iso(prev) });
    return ranges;
  };
  const out = new Map<string, PlanSchedule | null>();

  const shared = rows.filter((r) => !r.fullTime);
  const occupied = new Map<number, string>();
  // 1) Dates set by hand.
  for (const r of shared.filter((x) => x.manualFrom && x.manualTo)) {
    const from = Math.max(1, r.manualFrom!);
    const to = Math.min(daysInMonth, r.manualTo!);
    const days: number[] = [];
    let overlap = false;
    for (let d = from; d <= to; d += 1) {
      if (occupied.has(d)) overlap = true;
      occupied.set(d, r.id);
      days.push(d);
    }
    out.set(r.id, days.length ? { ranges: toRanges(days), days: days.length, manual: true, overlap } : null);
  }
  // Mark clashes on the earlier hand-set row too.
  for (const r of shared.filter((x) => x.manualFrom && x.manualTo)) {
    const sched = out.get(r.id);
    if (!sched || sched.overlap) continue;
    for (let d = Math.max(1, r.manualFrom!); d <= Math.min(daysInMonth, r.manualTo!); d += 1) {
      if (occupied.get(d) !== r.id) {
        sched.overlap = true;
        break;
      }
    }
  }
  // 2) Everyone else on the free days.
  const auto = shared
    .filter((x) => !(x.manualFrom && x.manualTo))
    .sort(
      (a, b) =>
        Number(b.locked) - Number(a.locked) ||
        (a.priorityRank ?? 999) - (b.priorityRank ?? 999) ||
        a.siteName.localeCompare(b.siteName)
    );
  let cumulative = 0;
  let cursor = 1;
  for (const r of auto) {
    if (r.days <= 0) {
      out.set(r.id, null);
      continue;
    }
    const want = Math.round(cumulative + r.days) - Math.round(cumulative);
    cumulative += r.days;
    const days: number[] = [];
    while (days.length < want && cursor <= daysInMonth) {
      if (!occupied.has(cursor)) {
        occupied.set(cursor, r.id);
        days.push(cursor);
      }
      cursor += 1;
    }
    out.set(r.id, days.length ? { ranges: toRanges(days), days: days.length, manual: false, overlap: days.length < want } : null);
  }
  // 3) Full-time roles: on every site from the 1st (or their own hand-set dates).
  for (const r of rows.filter((x) => x.fullTime)) {
    const from = r.manualFrom && r.manualTo ? Math.max(1, r.manualFrom) : 1;
    const to = r.manualFrom && r.manualTo ? Math.min(daysInMonth, r.manualTo) : Math.min(daysInMonth, Math.round(r.days));
    const days: number[] = [];
    for (let d = from; d <= to; d += 1) days.push(d);
    out.set(r.id, r.days > 0 && days.length ? { ranges: toRanges(days), days: days.length, manual: Boolean(r.manualFrom), overlap: false } : null);
  }
  return out;
}

/**
 * Whether a Left person's position has been taken over: a replacement recorded for them
 * ("Replacement for <name>"), or an open TO BE NAME slot already carrying it on the same project and
 * designation. Someone else simply holding the same designation there (a project can need two of the
 * same) does not count — the Left person's position stays open until it's actually filled.
 */
export function isPositionTakenOver(
  left: { id: string; staffName: string; siteName: string; projectId: string | null; designation: string },
  active: Array<{ id: string; staffName: string; siteName: string; projectId: string | null; designation: string; remark: string }>
) {
  const marker = `replacement for ${left.staffName.replace(/\s+/g, " ").trim().toLowerCase()}`;
  return active.some((a) => {
    if (a.id === left.id) return false;
    const sameProject = left.projectId ? a.projectId === left.projectId : a.siteName.trim().toLowerCase() === left.siteName.trim().toLowerCase();
    if (!sameProject || a.designation.trim().toLowerCase() !== left.designation.trim().toLowerCase()) return false;
    return a.remark.replace(/\s+/g, " ").trim().toLowerCase().startsWith(marker) || isOpenSlotStaffName(a.staffName);
  });
}

export function isOpenSlotStaffName(staffName: string) {
  const name = staffName.trim().toLowerCase();
  return name.includes("to be name") || name.includes("tbd") || name === "vacant";
}

/**
 * One group per real person per client type, so their days across that client's sites share one
 * 30-day month. Vacant positions —
 * "TO BE NAME" rows and Left people whose designation is still needed — are not people: each one is
 * its own group with its own month, otherwise every vacancy across all projects would share 30 days.
 */
function groupByStaff<T extends { id: string; staffName: string; status?: string; clientCategory?: string }>(rows: T[]) {
  const byName = new Map<string, T[]>();
  for (const row of rows) {
    const vacant = row.status === "LEFT" || isOpenSlotStaffName(row.staffName);
    // Each client type (NHAI, MORTH, NH Division, Other) is planned on its own 30-day month: a person on
    // NHAI and MORTH sites gets 30 days for each, and is only compared within the same client type.
    const key = vacant
      ? `vacant:${row.id}`
      : `${row.clientCategory ?? "OTHER"}|${row.staffName.trim().toLowerCase() || row.id}`;
    const list = byName.get(key) ?? [];
    list.push(row);
    byName.set(key, list);
  }
  return [...byName.values()];
}

/** Flattens the linked project's number onto the assignment — it's a display/edit convenience, not a
 * column on this table, so every response that returns an assignment goes through this. */
function serializeAssignment<T extends { project?: { projectNumber: string | null } | null }>(row: T) {
  const { project, ...rest } = row;
  return { ...rest, projectNumber: project?.projectNumber ?? null };
}

/** An explicit choice always wins; otherwise guessed from the site name, since the register's own
 * naming already distinguishes MORTH/NHAI sites — anything else defaults to OTHER until corrected. */
function resolveClientCategory(explicit: SubStaffClientCategory | undefined, siteName: string): SubStaffClientCategory {
  if (explicit) return explicit;
  const name = siteName.toLowerCase();
  if (name.includes("morth")) return "MORTH";
  if (name.includes("nhai")) return "NHAI";
  return "OTHER";
}

export const subStaffService = {
  async list(filters: {
    status?: SubStaffAssignmentStatus;
    staffName?: string;
    siteName?: string;
    designation?: string;
    clientCategory?: SubStaffClientCategory;
  }) {
    const rows = await subStaffRepository.list(filters);
    return rows.map(serializeAssignment);
  },

  /**
   * Dropdown options for the staff form. Staff names include everyone on the TPI roster as well as
   * the register, and `staffHints` says, per name, which projects that person is already on — so
   * picking someone in Add Staff immediately shows how loaded they are.
   */
  async getOptions() {
    const [designations, staffNames, roster, active] = await Promise.all([
      subStaffRepository.distinctDesignations(),
      subStaffRepository.distinctStaffNames(),
      tpiStaffRepository.list(),
      subStaffRepository.list({ status: "ACTIVE" })
    ]);
    const merged = new Set([...DESIGNATION_SEED, ...designations]);

    const names = new Map<string, string>();
    for (const name of staffNames) names.set(normalizeStaffName(name), name);
    for (const m of roster) if (!names.has(m.nameKey)) names.set(normalizeStaffName(m.name), m.name);

    const staffHints: Record<string, { projectCount: number; projects: string[]; rosterDesignation: string }> = {};
    for (const m of roster) {
      staffHints[normalizeStaffName(m.name)] = { projectCount: 0, projects: [], rosterDesignation: m.designation };
    }
    for (const row of active) {
      if (this._isOpenSlotName(row.staffName)) continue;
      const key = normalizeStaffName(row.staffName);
      const hint = (staffHints[key] ??= { projectCount: 0, projects: [], rosterDesignation: "" });
      const label = `${row.siteName} (${row.designation || "—"})`;
      if (!hint.projects.includes(label)) hint.projects.push(label);
    }
    for (const hint of Object.values(staffHints)) {
      hint.projectCount = new Set(hint.projects.map((p) => p.replace(/ \(.*\)$/, "").toLowerCase())).size;
    }

    return {
      designations: Array.from(merged).sort((a, b) => a.localeCompare(b)),
      staffNames: [...names.values()].sort((a, b) => a.localeCompare(b)),
      staffHints
    };
  },

  async create(rawPayload: AssignmentFields) {
    const payload = resolveEotSplit(rawPayload);
    if (!payload.staffName?.trim()) throw notFound("Staff name is required");
    const sortOrder = await subStaffRepository.nextSortOrder();
    const startDate = parseDateField(payload.startDate) ?? null;
    const endDate =
      parseDateField(payload.endDate) ?? defaultEndDate(startDate, Number(payload.totalPeriodMonths) || 0);
    const project = await resolveProject(payload.projectId, payload.siteName, payload.projectNumber);
    const resolvedSiteName = project?.name ?? payload.siteName?.trim() ?? "";
    const created = await subStaffRepository.create({
      siteName: resolvedSiteName,
      projectId: project?.id ?? null,
      clientCategory: resolveClientCategory(payload.clientCategory, resolvedSiteName),
      staffName: payload.staffName.trim(),
      designation: payload.designation?.trim() || "",
      coOrdinator: payload.coOrdinator?.trim() || "",
      startDate,
      endDate,
      lastBilledMonth: parseDateField(payload.lastBilledMonth) ?? null,
      lastBilledDate: parseDateField(payload.lastBilledDate) ?? null,
      remark: payload.remark?.trim() || "",
      status: payload.status ?? "ACTIVE",
      eotAppliesTo: payload.eotAppliesTo ?? "DLP",
      sortOrder,
      ...normalizeNumbers(payload)
    });
    return serializeAssignment(created);
  },

  async bulkImport(rows: AssignmentFields[]) {
    const created: Array<{ row: number; id: string }> = [];
    const errors: Array<{ row: number; message: string }> = [];
    for (let index = 0; index < rows.length; index += 1) {
      try {
        const entry = await this.create(rows[index]);
        created.push({ row: index + 1, id: entry.id });
      } catch (error) {
        errors.push({ row: index + 1, message: error instanceof Error ? error.message : "Failed to import row" });
      }
    }
    return { createdCount: created.length, failedCount: errors.length, created, errors };
  },

  async update(id: string, rawPayload: AssignmentFields) {
    const existing = await subStaffRepository.findById(id);
    if (!existing) throw notFound("Assignment not found");
    const payload = resolveEotSplit(rawPayload, existing);

    const startDate = payload.startDate === undefined ? undefined : parseDateField(payload.startDate);
    let endDate = payload.endDate === undefined ? undefined : parseDateField(payload.endDate);
    if (endDate === null && payload.startDate !== undefined) {
      // End date cleared while start/period are being (re)set — fall back to the computed default.
      endDate =
        defaultEndDate(
          startDate ?? existing.startDate,
          payload.totalPeriodMonths ?? existing.totalPeriodMonths
        ) ?? null;
    }

    const touchesProject =
      payload.projectId !== undefined || payload.siteName !== undefined || payload.projectNumber !== undefined;
    const project = touchesProject
      ? await resolveProject(payload.projectId, payload.siteName ?? existing.siteName, payload.projectNumber)
      : undefined;

    const updated = await subStaffRepository.update(id, {
      siteName: project !== undefined ? (project?.name ?? payload.siteName?.trim() ?? "") : undefined,
      projectId: project !== undefined ? (project?.id ?? null) : undefined,
      clientCategory: payload.clientCategory,
      staffName: payload.staffName?.trim(),
      designation: payload.designation?.trim(),
      coOrdinator: payload.coOrdinator?.trim(),
      eotAppliesTo: payload.eotAppliesTo,
      startDate,
      endDate,
      lastBilledMonth: parseDateField(payload.lastBilledMonth),
      lastBilledDate: parseDateField(payload.lastBilledDate),
      remark: payload.remark?.trim(),
      status: payload.status,
      ...normalizeNumbers(payload)
    });

    // Marking someone Left keeps their row as the record of that position: its unused MM (split by
    // Construction / DLP) stays visible, Planning keeps planning the designation from it, and Replace
    // adds the next person from it. No separate "TO BE NAME" placeholder is created.

    return serializeAssignment(updated);
  },

  /**
   * The project's own end date — the one most of its active records share. A Left record's End Date is
   * the day that person left, so anything taking over their position uses this instead.
   */
  async _projectEndDate(siteName: string, projectId: string | null): Promise<string | null> {
    const rows = (await subStaffRepository.list({ status: "ACTIVE" })).filter(
      (r) =>
        r.endDate &&
        (projectId ? r.projectId === projectId : r.siteName.trim().toLowerCase() === siteName.trim().toLowerCase())
    );
    const counts = new Map<string, number>();
    for (const r of rows) {
      const k = r.endDate!.toISOString();
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  },

  async remove(id: string) {
    const existing = await subStaffRepository.findById(id);
    if (!existing) throw notFound("Assignment not found");
    await subStaffRepository.delete(id);
  },

  /** Mirrors the client's manual "Multiple Designation" sheet: active staff on 2+ designation/site rows. */
  async getClashReport() {
    const assignments = await subStaffRepository.list({ status: "ACTIVE" });
    const byName = new Map<string, typeof assignments>();
    for (const row of assignments) {
      if (isFullTimeDesignation(row.designation)) continue; // full-time on every project — not a clash
      if (isOpenSlotStaffName(row.staffName)) continue; // "TO BE NAME" is a vacancy, not a staff member
      const name = row.staffName.trim().toLowerCase();
      if (!name) continue;
      // NHAI and MORTH (and NH Division / Other) are compared separately — someone on one NHAI site and
      // one MORTH site is not a clash.
      const key = `${row.clientCategory}|${name}`;
      const list = byName.get(key) ?? [];
      list.push(row);
      byName.set(key, list);
    }
    const clashes = [...byName.values()]
      .filter((list) => list.length > 1)
      .map((list) => ({
        staffName: list[0].staffName,
        clientCategory: list[0].clientCategory,
        assignments: list.map((row) => ({
          id: row.id,
          siteName: row.siteName,
          designation: row.designation,
          rate: row.rate
        }))
      }))
      .sort((a, b) => a.staffName.localeCompare(b.staffName) || a.clientCategory.localeCompare(b.clientCategory));
    return { clashCount: clashes.length, clashes };
  },

  /** The competing assignments for one person in one month, plus a fingerprint of every number the
   * AI sees — so a saved answer can be flagged out of date once any of them changes. */
  async _clashInputs(staffName: string, year: number, month: number, clientCategory?: SubStaffClientCategory) {
    const asOf = new Date(Date.UTC(year, month - 1, 1, 12, 0, 0));
    const normalized = staffName.trim().toLowerCase();
    const assignments = (await subStaffRepository.list({ status: "ACTIVE" })).filter(
      (row) =>
        row.staffName.trim().toLowerCase() === normalized &&
        !isFullTimeDesignation(row.designation) &&
        (!clientCategory || row.clientCategory === clientCategory)
    );
    const entries = assignments.map((row) => ({ row, metrics: computeMetrics(row, asOf) }));
    const fingerprint = createHash("sha1")
      .update(
        JSON.stringify(
          entries
            .map(({ row, metrics }) => [
              row.id,
              row.rate,
              metrics.currentPhase,
              metrics.remainingConsMonths,
              metrics.remainingDlpMonths,
              metrics.staffBalanceMmConstruction,
              metrics.staffBalanceMmDlp
            ])
            .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
        )
      )
      .digest("hex");
    return { entries, fingerprint, cacheKey: `${normalized}|${year}-${month}${clientCategory ? `|${clientCategory}` : ""}` };
  },

  /**
   * Returns the saved AI clash solution for this person and month, if one exists — never calls the AI.
   * `stale` is true when this person's assignments/balances have changed since it was generated.
   */
  async getSavedClashSolution(staffName: string, year: number, month: number, clientCategory?: SubStaffClientCategory) {
    const { entries, fingerprint, cacheKey } = await this._clashInputs(staffName, year, month, clientCategory);
    const saved = await subStaffRepository.getAiCache("clash-solution", cacheKey);
    if (!saved) return { saved: null };
    const payload = saved.payload as {
      explanation: string;
      allocations: Array<{ assignmentId: string; siteName: string; designation: string; constructionDays: number; dlpDays: number }>;
      edited?: boolean;
      freeForDeployment?: boolean;
    };
    const knownIds = new Set(entries.map((e) => e.row.id));
    return {
      saved: {
        explanation: payload.explanation ?? "",
        // Drop rows for assignments that have since been removed or marked Left.
        allocations: (payload.allocations ?? []).filter((a) => knownIds.has(a.assignmentId)),
        edited: Boolean(payload.edited),
        freeForDeployment: Boolean(payload.freeForDeployment),
        savedAt: saved.updatedAt.toISOString(),
        stale: saved.fingerprint !== fingerprint
      }
    };
  },

  /**
   * AI clash solution, saved per person per month. Unless `regenerate` is set, a saved answer is
   * returned as-is with no AI call — so the same question is only ever paid for once.
   */
  async getClashSolution(
    staffName: string,
    year: number,
    month: number,
    regenerate = false,
    clientCategory?: SubStaffClientCategory
  ) {
    if (!regenerate) {
      const existing = await this.getSavedClashSolution(staffName, year, month, clientCategory);
      if (existing.saved) return { ...existing.saved, fromCache: true };
    }
    const { entries, fingerprint, cacheKey } = await this._clashInputs(staffName, year, month, clientCategory);
    // No MM balance left to plan on any of these sites (or they're all completed): there's nothing for
    // the AI to split, so don't pay for a call — say they're free for deployment elsewhere instead.
    if (entries.length >= 2 && entries.every((e) => e.metrics.suggestedDaysPerMonth <= 0)) {
      const free = {
        explanation:
          `${staffName} has no MM balance left to plan on any of these ${entries.length} sites this month ` +
          `(MM fully used or the project period is over), so no days are needed here. They are free for ` +
          `deployment on another site in the same designation — see the suggested placements below.`,
        allocations: entries.map(({ row }) => ({
          assignmentId: row.id,
          siteName: row.siteName,
          designation: row.designation,
          constructionDays: 0,
          dlpDays: 0
        })),
        freeForDeployment: true,
        edited: false
      };
      const saved = await subStaffRepository.saveAiCache("clash-solution", cacheKey, fingerprint, free);
      return { ...free, savedAt: saved.updatedAt.toISOString(), stale: false, fromCache: false };
    }
    const generated = await this._generateClashSolution(staffName, year, month, clientCategory);
    const saved = await subStaffRepository.saveAiCache("clash-solution", cacheKey, fingerprint, {
      ...generated,
      edited: false
    });
    return { ...generated, edited: false, savedAt: saved.updatedAt.toISOString(), stale: false, fromCache: false };
  },

  /**
   * Applies a (possibly hand-edited) clash solution to the month's plan in one go — every row saved
   * and confirmed so a later Generate/Refresh keeps it — and saves the edited version as this
   * month's solution, so reopening shows exactly what was applied.
   */
  async applyClashSolution(
    staffName: string,
    year: number,
    month: number,
    explanation: string,
    allocations: Array<{ assignmentId: string; siteName: string; designation: string; constructionDays: number; dlpDays: number }>,
    clientCategory?: SubStaffClientCategory
  ) {
    const { entries, fingerprint, cacheKey } = await this._clashInputs(staffName, year, month, clientCategory);
    const byId = new Map(entries.map((e) => [e.row.id, e]));
    const rows = allocations
      .filter((a) => byId.has(a.assignmentId))
      .map((a) => {
        const phase = byId.get(a.assignmentId)!.metrics.currentPhase;
        // Same one-phase rule as everywhere else: a project's month goes only to its current phase.
        return {
          assignmentId: a.assignmentId,
          plannedDaysConstruction: phase === "CONSTRUCTION" ? round2(a.constructionDays) : 0,
          plannedDaysDlp: phase === "DLP" ? round2(a.dlpDays) : 0
        };
      });
    await subStaffRepository.setPlansBulk(year, month, rows);
    await subStaffRepository.saveAiCache("clash-solution", cacheKey, fingerprint, {
      explanation,
      allocations: allocations
        .filter((a) => byId.has(a.assignmentId))
        .map((a) => {
          const row = rows.find((r) => r.assignmentId === a.assignmentId)!;
          return { ...a, constructionDays: row.plannedDaysConstruction, dlpDays: row.plannedDaysDlp };
        }),
      edited: true
    });
    return { appliedCount: rows.length };
  },

  /** Asks the AI for a fresh day split (always a paid call — callers go through getClashSolution). */
  async _generateClashSolution(staffName: string, year: number, month: number, clientCategory?: SubStaffClientCategory) {
    if (!env.OPENROUTER_API_KEY) {
      throw badRequest("AI clash resolution isn't configured — set OPENROUTER_API_KEY on the server.");
    }
    const { entries } = await this._clashInputs(staffName, year, month, clientCategory);
    if (entries.length < 2) {
      throw badRequest("No clash to resolve for this person — they're on fewer than 2 competing assignments.");
    }

    const projectLines = entries
      .map(
        ({ row, metrics }, i) =>
          `${i + 1}. assignmentId=${row.id} | Project: ${row.siteName} | Designation: ${row.designation} | ` +
          `Current Phase this month: ${metrics.currentPhase} | `+
          `Rate: ${row.rate}/month | Remaining Construction Months: ${metrics.remainingConsMonths.toFixed(2)} | ` +
          `Remaining DLP Months: ${metrics.remainingDlpMonths.toFixed(2)} | Staff Balance MM (Construction): ${metrics.staffBalanceMmConstruction.toFixed(2)} | ` +
          `Staff Balance MM (DLP): ${metrics.staffBalanceMmDlp.toFixed(2)} | Suggested Days (Construction): ${metrics.suggestedDaysConstruction.toFixed(1)} | ` +
          `Suggested Days (DLP): ${metrics.suggestedDaysDlp.toFixed(1)}`
      )
      .join("\n");

    const systemPrompt = [
      "You help an accounts team split one staff member's working days across multiple projects they're",
      "assigned to at the same time, for one specific calendar month. The person can give at most 30",
      "days total across ALL listed assignments combined (construction + DLP days summed over every",
      "assignment) — never more.",
      "Prioritize projects that are ending sooner (lower Remaining Months) and projects worth more",
      "(higher Rate), the same way a human planner would, but use judgment rather than a rigid formula —",
      "e.g. don't starve a lower-priority project down to 0 days every single month if it still has a",
      "meaningful balance and some time left.",
      "Respond with JSON only, no prose outside the JSON, in exactly this shape:",
      '{"explanation": "short plain-language paragraph explaining the recommended split and why",',
      ' "allocations": [{"assignmentId": "...", "constructionDays": number, "dlpDays": number}, ...]}',
      "Each project is in exactly ONE phase this month (given as Current Phase): if it is CONSTRUCTION,",
      "give only constructionDays and set dlpDays=0; if it is DLP, give only dlpDays and set",
      "constructionDays=0; if it is COMPLETED, give 0 for both. Never split one project's days between",
      "Construction and DLP in the same month.",
      "Include one allocation entry per assignmentId given below."
    ].join("\n");

    const userPrompt = `Staff member: ${staffName}\nMonth: ${month}/${year}\n\nAssignments:\n${projectLines}`;

    let content: string | undefined;
    try {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.OPENROUTER_API_KEY}`
        },
        body: JSON.stringify({
          model: env.OPENROUTER_MODEL,
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt }
          ]
        })
      });

      if (!response.ok) {
        logger.warn({ status: response.status }, "OpenRouter clash-solution request failed");
        throw badRequest("The AI service didn't respond — please try again.");
      }

      const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      content = payload.choices?.[0]?.message?.content;
    } catch (error) {
      if (error instanceof Error && "statusCode" in error) throw error;
      logger.warn({ err: error }, "OpenRouter clash-solution unavailable");
      throw badRequest("Could not reach the AI service — please try again.");
    }

    if (!content) throw badRequest("The AI service returned an empty response — please try again.");

    const start = content.indexOf("{");
    const end = content.lastIndexOf("}");
    let parsed: { explanation?: string; allocations?: Array<{ assignmentId?: string; constructionDays?: number; dlpDays?: number }> } | null = null;
    if (start !== -1 && end !== -1 && end > start) {
      try {
        parsed = JSON.parse(content.slice(start, end + 1));
      } catch {
        parsed = null;
      }
    }
    if (!parsed) throw badRequest("Could not understand the AI's response — please try again.");

    const knownIds = new Set(entries.map((e) => e.row.id));
    const byId = new Map((parsed.allocations ?? []).map((a) => [a.assignmentId, a]));
    const allocations = entries.map(({ row, metrics }) => {
      const suggestion = byId.get(row.id);
      const clamp = (value: number | undefined, fallback: number) =>
        Number.isFinite(value) ? Math.min(31, Math.max(0, round2(value as number))) : fallback;
      return {
        assignmentId: row.id,
        siteName: row.siteName,
        designation: row.designation,
        constructionDays:
          metrics.currentPhase === "CONSTRUCTION" ? clamp(suggestion?.constructionDays, metrics.suggestedDaysConstruction) : 0,
        dlpDays: metrics.currentPhase === "DLP" ? clamp(suggestion?.dlpDays, metrics.suggestedDaysDlp) : 0
      };
    });
    // Drop anything the AI invented that isn't actually one of this person's assignments.
    const filteredAllocations = allocations.filter((a) => knownIds.has(a.assignmentId));
    // Never hand back more than a 30-day month in total — scale down proportionally if the AI overshot.
    const total = filteredAllocations.reduce((sum, a) => sum + a.constructionDays + a.dlpDays, 0);
    if (total > 30) {
      const factor = 30 / total;
      for (const a of filteredAllocations) {
        a.constructionDays = round2(a.constructionDays * factor);
        a.dlpDays = round2(a.dlpDays * factor);
      }
    }

    return {
      explanation: typeof parsed.explanation === "string" ? parsed.explanation : "",
      allocations: filteredAllocations
    };
  },

  /**
   * What the monthly plan covers: every active assignment, plus Left people whose position is still
   * needed — MM balance unused, project not over, and nobody active (a replacement or an open slot)
   * holding that designation on the project. Their days are planned for the designation, so the
   * attendance is there for whoever gets deployed.
   */
  async _planAssignments(asOf: Date) {
    const all = await subStaffRepository.list({});
    const active = all.filter((r) => r.status === "ACTIVE");
    const openLeft = all.filter((r) => {
      if (r.status !== "LEFT" || isOpenSlotStaffName(r.staffName)) return false;
      if (r.totalMm - r.usedMm <= 0.01) return false;
      if (computeMetrics(r, asOf).currentPhase === "COMPLETED") return false;
      return !isPositionTakenOver(r, active);
    });
    return [...active, ...openLeft];
  },

  /**
   * Auto-generates (or refreshes) this month's planned days for every active assignment, grouped by
   * staff member so one person's days across all their sites never exceed a 30-day month — see
   * allocatePersonMonth for the phase and priority rules. Confirmed rows are left untouched.
   */
  async generatePlan(year: number, month: number) {
    const asOf = new Date(Date.UTC(year, month - 1, 1, 12, 0, 0));
    const assignments = await this._planAssignments(asOf);

    const writes: Array<Promise<unknown>> = [];
    for (const group of groupByStaff(assignments)) {
      for (const [assignmentId, allocation] of allocatePersonMonth(group, year, month, asOf)) {
        if (allocation.locked && !allocation.needsPhaseFix) continue;
        writes.push(
          subStaffRepository.upsertPlan(
            assignmentId,
            year,
            month,
            { plannedDaysConstruction: allocation.plannedDaysConstruction, plannedDaysDlp: allocation.plannedDaysDlp },
            !allocation.locked // a confirmed row stays confirmed — only its phase is corrected
          )
        );
      }
    }
    await Promise.all(writes);
    return this.getPlanGrid(year, month);
  },

  async setPlanDay(
    assignmentId: string,
    year: number,
    month: number,
    field: "construction" | "dlp",
    value: number,
    keepDates = false
  ) {
    const assignment = await subStaffRepository.findById(assignmentId);
    if (!assignment) throw notFound("Assignment not found");
    const existing = assignment.inputPlans.find((p) => p.year === year && p.month === month);
    const phase = computeMetrics(assignment, new Date(Date.UTC(year, month - 1, 1, 12, 0, 0))).currentPhase;
    const fieldPhase = field === "construction" ? "CONSTRUCTION" : "DLP";
    if (value > 0 && phase !== "COMPLETED" && phase !== fieldPhase) {
      throw badRequest(
        `This project is in its ${phase === "CONSTRUCTION" ? "Construction" : "DLP"} period for ${month}/${year} — ` +
          `enter the days as ${phase === "CONSTRUCTION" ? "Construction" : "DLP"} days, not ${fieldPhase === "CONSTRUCTION" ? "Construction" : "DLP"}.`
      );
    }
    let plannedDaysConstruction = field === "construction" ? round2(value) : existing?.plannedDaysConstruction ?? 0;
    let plannedDaysDlp = field === "dlp" ? round2(value) : existing?.plannedDaysDlp ?? 0;
    // Entering days for the month's phase clears any old days left in the other phase — one phase per month.
    if (value > 0 && phase === "CONSTRUCTION") plannedDaysDlp = 0;
    if (value > 0 && phase === "DLP") plannedDaysConstruction = 0;
    await subStaffRepository.upsertPlan(assignmentId, year, month, { plannedDaysConstruction, plannedDaysDlp }, false);
    // Hand-set dates that no longer match the number of days go back to being laid out automatically.
    if (!keepDates && existing?.scheduleFromDay && existing.scheduleToDay) {
      const span = existing.scheduleToDay - existing.scheduleFromDay + 1;
      if (Math.round(plannedDaysConstruction + plannedDaysDlp) !== span) {
        await subStaffRepository.setPlanDates(assignmentId, year, month, null, null);
      }
    }
    // Already posted to Used MM: correct Used MM by the change, so it always matches the days on record.
    if (existing?.postedAt) {
      const newMm = round2((plannedDaysConstruction + plannedDaysDlp) / 30);
      const delta = round2(newMm - existing.postedMm);
      if (delta !== 0) {
        await subStaffRepository.applyPosting([
          {
            planId: existing.id,
            assignmentId,
            usedMm: round2(Math.max(0, assignment.usedMm + delta)),
            plan: { postedMm: newMm }
          }
        ]);
      }
    }
    return this.getPlanGrid(year, month);
  },

  /**
   * Posts a month's confirmed attendance into the staff register: for every confirmed or hand-edited
   * row (not vacant positions) not yet posted, adds its days / 30 to the person's Used MM and moves
   * their Last Billed Month / Date to this month (never backwards). Each row is posted once; the MM
   * added and the previous billing dates are kept on the plan row so Undo restores exactly.
   */
  async postMonth(year: number, month: number) {
    const monthStart = new Date(Date.UTC(year, month - 1, 1, 12, 0, 0));
    const monthEnd = new Date(Date.UTC(year, month, 0, 12, 0, 0));
    const assignments = await subStaffRepository.list({ status: "ACTIVE" });
    const items: Parameters<typeof subStaffRepository.applyPosting>[0] = [];
    let totalMm = 0;
    for (const row of assignments) {
      if (isOpenSlotStaffName(row.staffName)) continue;
      const plan = row.inputPlans.find((p) => p.year === year && p.month === month);
      if (!plan || plan.autoPlanned || plan.postedAt) continue;
      const days = plan.plannedDaysConstruction + plan.plannedDaysDlp;
      if (days <= 0) continue;
      const mm = round2(days / 30);
      const moveBilling = !row.lastBilledDate || row.lastBilledDate.getTime() < monthEnd.getTime();
      totalMm += mm;
      items.push({
        planId: plan.id,
        assignmentId: row.id,
        usedMm: round2(row.usedMm + mm),
        lastBilledMonth: moveBilling ? monthStart : undefined,
        lastBilledDate: moveBilling ? monthEnd : undefined,
        plan: {
          postedMm: mm,
          postedAt: new Date(),
          prevLastBilledMonth: row.lastBilledMonth,
          prevLastBilledDate: row.lastBilledDate
        }
      });
    }
    if (items.length === 0) {
      throw badRequest("Nothing to post — no confirmed (or hand-edited) days this month that aren't already posted.");
    }
    await subStaffRepository.applyPosting(items);
    return { postedCount: items.length, totalMm: round2(totalMm) };
  },

  /** Reverses a month's posting: takes back exactly the MM it added and restores the previous Last
   * Billed Month / Date where they still show this month (i.e. weren't changed since). */
  async unpostMonth(year: number, month: number) {
    const monthEnd = new Date(Date.UTC(year, month, 0, 12, 0, 0));
    const assignments = await subStaffRepository.list({});
    const items: Parameters<typeof subStaffRepository.applyPosting>[0] = [];
    for (const row of assignments) {
      const plan = row.inputPlans.find((p) => p.year === year && p.month === month);
      if (!plan?.postedAt) continue;
      const stillThisMonth = row.lastBilledDate?.toISOString().slice(0, 10) === monthEnd.toISOString().slice(0, 10);
      items.push({
        planId: plan.id,
        assignmentId: row.id,
        usedMm: round2(Math.max(0, row.usedMm - plan.postedMm)),
        lastBilledMonth: stillThisMonth ? plan.prevLastBilledMonth : undefined,
        lastBilledDate: stillThisMonth ? plan.prevLastBilledDate : undefined,
        plan: { postedMm: 0, postedAt: null, prevLastBilledMonth: null, prevLastBilledDate: null }
      });
    }
    if (items.length === 0) throw badRequest("This month hasn't been posted.");
    await subStaffRepository.applyPosting(items);
    return { unpostedCount: items.length };
  },

  /**
   * Sets this month's attendance dates by hand (day of month, inclusive) — the planned days become the
   * number of days in that range, in the project's phase for the month, and the row counts as
   * hand-edited (confirmed). `from`/`to` null puts the row back on automatic dates.
   */
  async setPlanDates(assignmentId: string, year: number, month: number, from: number | null, to: number | null) {
    const assignment = await subStaffRepository.findById(assignmentId);
    if (!assignment) throw notFound("Assignment not found");
    if (from === null || to === null) {
      await subStaffRepository.setPlanDates(assignmentId, year, month, null, null);
      return this.getPlanGrid(year, month);
    }
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > daysInMonth || from > to) {
      throw badRequest(`Pick dates within the month (1–${daysInMonth}), with the start on or before the end.`);
    }
    const phase = computeMetrics(assignment, new Date(Date.UTC(year, month - 1, 1, 12, 0, 0))).currentPhase;
    if (phase === "COMPLETED") throw badRequest("This project's period is over for this month — no attendance can be planned.");
    await this.setPlanDay(assignmentId, year, month, phase === "DLP" ? "dlp" : "construction", to - from + 1, true);
    await subStaffRepository.setPlanDates(assignmentId, year, month, from, to);
    return this.getPlanGrid(year, month);
  },

  /** Locks (or unlocks) a month's plan for one assignment, independent of its day values — a "Confirmed"
   * checkbox the user ticks once they're happy with the numbers, so a later Generate/Refresh never
   * silently rewrites it. Internally this is the same autoPlanned flag Generate Plan already respects. */
  async confirmPlanDay(assignmentId: string, year: number, month: number, confirmed: boolean) {
    const assignment = await subStaffRepository.findById(assignmentId);
    if (!assignment) throw notFound("Assignment not found");
    const plan = assignment.inputPlans.find((p) => p.year === year && p.month === month);
    if (!confirmed && plan?.postedAt) {
      throw badRequest("This month is already posted to Used MM — undo the posting first, then unconfirm.");
    }
    await subStaffRepository.confirmPlan(assignmentId, year, month, confirmed);
    return this.getPlanGrid(year, month);
  },

  /** Data-cleanup helper: repoints every assignment on a duplicate Project record onto the real one and
   * deletes the now-empty duplicate — for cases like Billing's "Nandyal" vs the staff register's "MORTH
   * NANDYAL" creating two Project rows for the same real site. */
  async bulkReassignProject(fromProjectId: string, toProjectId: string, renameTo?: string) {
    if (fromProjectId === toProjectId) throw badRequest("Pick two different projects to reassign between.");
    const [fromProject, toProject] = await Promise.all([
      projectRepository.findById(fromProjectId),
      projectRepository.findById(toProjectId)
    ]);
    if (!fromProject || !toProject) throw notFound("One of the selected projects was not found");

    try {
      return await projectRepository.mergeProjects(fromProjectId, toProjectId, renameTo);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Cannot merge because")) {
        throw badRequest(error.message);
      }
      throw error;
    }
  },

  /** Data-cleanup helper: renames a designation across every record that uses it (e.g. fixing "CAD
   * EXPERT" / "CAD Expert" typed inconsistently during import into one canonical spelling). */
  async bulkRenameDesignation(fromDesignation: string, toDesignation: string) {
    const result = await subStaffRepository.renameDesignation(fromDesignation, toDesignation);
    return { updatedCount: result.count };
  },

  /** Known ways the register marks an unfilled position — matched loosely since the real data has
   * several casing variants ("TO BE NAME", "To Be Name", ...). */
  _isOpenSlotName(staffName: string): boolean {
    const name = staffName.trim().toLowerCase();
    return name.includes("to be name") || name.includes("tbd") || name === "vacant";
  },

  /**
   * Once a person is fully done with a site (both phases completed), this looks for other ACTIVE
   * assignments in the same designation that are still unfilled placeholder rows ("TO BE NAME") — so
   * their next posting can be suggested instead of leaving them idle. When there's more than one
   * candidate, also asks the AI (if configured) to rank them by remaining time and rate; with 0 or 1
   * candidates there's nothing to rank, so the AI is skipped entirely to avoid spending a call on it.
   */
  async getReassignmentSuggestions(assignmentId: string, regenerate = false) {
    const assignment = await subStaffRepository.findById(assignmentId);
    if (!assignment) throw notFound("Assignment not found");
    const asOf = new Date();
    const metrics = computeMetrics(assignment, asOf);
    if (metrics.remainingConsMonths > 0 || metrics.remainingDlpMonths > 0) {
      throw badRequest("This assignment isn't completed yet — reassignment suggestions are for completed ones.");
    }

    const sameDesignation = await subStaffRepository.list({ status: "ACTIVE", designation: assignment.designation });
    const openSlots = sameDesignation.filter(
      (row) =>
        row.id !== assignmentId &&
        row.designation.trim().toLowerCase() === assignment.designation.trim().toLowerCase() &&
        this._isOpenSlotName(row.staffName)
    );

    const candidates = openSlots.map((row) => ({
      assignmentId: row.id,
      siteName: row.siteName,
      designation: row.designation,
      rate: row.rate,
      metrics: computeMetrics(row, asOf)
    }));

    let recommendation = "";
    let recommendationSavedAt: string | null = null;
    // The AI recommendation is saved per completed assignment and reused while the open-slot list it
    // ranked is unchanged — reopening this popup (or refocusing the tab) never pays for a second call.
    const fingerprint = createHash("sha1")
      .update(
        JSON.stringify(
          candidates
            .map((c) => [c.assignmentId, c.rate, c.metrics.remainingConsMonths, c.metrics.remainingDlpMonths])
            .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
        )
      )
      .digest("hex");
    if (candidates.length > 1 && !regenerate) {
      const cached = await subStaffRepository.getAiCache("reassignment", assignmentId);
      if (cached && cached.fingerprint === fingerprint) {
        recommendation = String((cached.payload as { recommendation?: string }).recommendation ?? "");
        recommendationSavedAt = cached.updatedAt.toISOString();
      }
    }
    if (candidates.length > 1 && env.OPENROUTER_API_KEY && !recommendationSavedAt) {
      const lines = candidates
        .map(
          (c, i) =>
            `${i + 1}. assignmentId=${c.assignmentId} | Project: ${c.siteName} | Rate: ${c.rate}/month | ` +
            `Remaining Construction Months: ${c.metrics.remainingConsMonths.toFixed(2)} | Remaining DLP Months: ${c.metrics.remainingDlpMonths.toFixed(2)}`
        )
        .join("\n");
      try {
        const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.OPENROUTER_API_KEY}` },
          body: JSON.stringify({
            model: env.OPENROUTER_MODEL,
            temperature: 0.2,
            messages: [
              {
                role: "system",
                content:
                  "You help an accounts team pick which open (unfilled) position a now-free staff member should move " +
                  "into next, from a short list of same-designation open slots. Prefer projects ending sooner and worth " +
                  "more. Reply with one short plain-language paragraph only, no JSON, no lists."
              },
              {
                role: "user",
                content: `${assignment.staffName} just finished ${assignment.siteName} (${assignment.designation}). Open slots:\n${lines}`
              }
            ]
          })
        });
        if (response.ok) {
          const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
          recommendation = payload.choices?.[0]?.message?.content ?? "";
          if (recommendation) {
            const saved = await subStaffRepository.saveAiCache("reassignment", assignmentId, fingerprint, { recommendation });
            recommendationSavedAt = saved.updatedAt.toISOString();
          }
        } else {
          logger.warn({ status: response.status }, "OpenRouter reassignment-suggestion request failed");
        }
      } catch (error) {
        logger.warn({ err: error }, "OpenRouter reassignment-suggestion unavailable");
      }
    }

    return {
      completedAssignment: { staffName: assignment.staffName, siteName: assignment.siteName, designation: assignment.designation },
      candidates: candidates.map((c) => ({
        assignmentId: c.assignmentId,
        siteName: c.siteName,
        designation: c.designation,
        rate: c.rate,
        remainingConsMonths: c.metrics.remainingConsMonths,
        remainingDlpMonths: c.metrics.remainingDlpMonths
      })),
      recommendation,
      recommendationSavedAt
    };
  },

  /** Fills an open "TO BE NAME" slot with a now-free staff member — just renames that placeholder row,
   * it's still the same assignment/site/designation, just no longer vacant. */
  async fillOpenSlot(openSlotAssignmentId: string, staffName: string) {
    if (!staffName.trim()) throw badRequest("Staff name is required");
    const existing = await subStaffRepository.findById(openSlotAssignmentId);
    if (!existing) throw notFound("Open slot assignment not found");
    const updated = await subStaffRepository.update(openSlotAssignmentId, { staffName: staffName.trim() });
    return serializeAssignment(updated);
  },

  /** Planning view: every active assignment with its (possibly not-yet-generated) plan for the month,
   * plus the recommended split and a plain-language explanation of how it was worked out. */
  async getPlanGrid(year: number, month: number, { save = true }: { save?: boolean } = {}) {
    const asOf = new Date(Date.UTC(year, month - 1, 1, 12, 0, 0));
    let assignments = await this._planAssignments(asOf);
    const allocations = new Map<string, PlanAllocation>();
    for (const group of groupByStaff(assignments)) {
      for (const [id, allocation] of allocatePersonMonth(group, year, month, asOf)) allocations.set(id, allocation);
    }

    // Rows nobody has confirmed or edited by hand follow the planner automatically: if their saved days
    // differ from the current split (e.g. saved before NHAI and MORTH got separate 30-day months, or
    // after balances / billing dates changed), they're brought up to date here — no need to remember
    // Generate / Refresh. Confirmed, hand-edited and posted rows are never touched.
    const syncWrites: Array<Promise<unknown>> = [];
    for (const row of assignments) {
      const allocation = allocations.get(row.id);
      if (!allocation || allocation.locked) continue;
      const plan = row.inputPlans.find((p) => p.year === year && p.month === month);
      if (plan && !plan.autoPlanned) continue;
      const cons = plan?.plannedDaysConstruction ?? 0;
      const dlp = plan?.plannedDaysDlp ?? 0;
      const differs =
        Math.abs(cons - allocation.plannedDaysConstruction) > 0.005 || Math.abs(dlp - allocation.plannedDaysDlp) > 0.005;
      if (!differs) continue;
      if (!save) {
        // View-only: show the same up-to-date days without storing them.
        const days = {
          plannedDaysConstruction: allocation.plannedDaysConstruction,
          plannedDaysDlp: allocation.plannedDaysDlp
        };
        if (plan) Object.assign(plan, days);
        else {
          row.inputPlans.push({
            id: "",
            assignmentId: row.id,
            year,
            month,
            ...days,
            autoPlanned: true,
            postedMm: 0,
            postedAt: null,
            prevLastBilledMonth: null,
            prevLastBilledDate: null,
            scheduleFromDay: null,
            scheduleToDay: null,
            createdAt: asOf,
            updatedAt: asOf
          });
        }
        continue;
      }
      syncWrites.push(
        subStaffRepository.upsertPlan(
          row.id,
          year,
          month,
          { plannedDaysConstruction: allocation.plannedDaysConstruction, plannedDaysDlp: allocation.plannedDaysDlp },
          true
        )
      );
    }
    if (syncWrites.length) {
      await Promise.all(syncWrites);
      assignments = await this._planAssignments(asOf);
    }
    // Calendar dates for each person's saved days, worked out across all their sites at once — so a
    // project's view shows the same dates as the person's.
    const schedule = new Map<string, PlanSchedule | null>();
    for (const group of groupByStaff(assignments)) {
      const entries = group.map((row) => {
        const plan = row.inputPlans.find((p) => p.year === year && p.month === month);
        return {
          id: row.id,
          days: (plan?.plannedDaysConstruction ?? 0) + (plan?.plannedDaysDlp ?? 0),
          priorityRank: allocations.get(row.id)?.priorityRank ?? null,
          locked: plan ? !plan.autoPlanned : false,
          fullTime: isFullTimeDesignation(row.designation),
          siteName: row.siteName,
          manualFrom: plan?.scheduleFromDay ?? null,
          manualTo: plan?.scheduleToDay ?? null
        };
      });
      for (const [id, range] of buildSchedule(entries, year, month)) schedule.set(id, range);
    }

    return assignments.map((row) => {
      const plan = row.inputPlans.find((p) => p.year === year && p.month === month);
      const allocation = allocations.get(row.id);
      return {
        assignment: serializeAssignment(row),
        metrics: computeMetrics(row, asOf),
        plannedDaysConstruction: plan?.plannedDaysConstruction ?? 0,
        plannedDaysDlp: plan?.plannedDaysDlp ?? 0,
        autoPlanned: plan?.autoPlanned ?? true,
        recommendedDaysConstruction: allocation?.plannedDaysConstruction ?? 0,
        recommendedDaysDlp: allocation?.plannedDaysDlp ?? 0,
        planNote: allocation?.note ?? "",
        priorityRank: allocation?.priorityRank ?? null,
        schedule: schedule.get(row.id) ?? null,
        postedMm: plan?.postedMm ?? 0,
        postedAt: plan?.postedAt ? plan.postedAt.toISOString() : null
      };
    });
  },

  /**
   * Renames a project (its Project record and every staff record on it) and/or changes its client type
   * (NHAI / MORTH / NH Division / Other) for all of its staff — e.g. a site imported as "Morth-..." that
   * is actually an NHAI project. A new name that another project already uses is refused: merge the two
   * with Fix Duplicates instead.
   */
  async renameProject(siteName: string, newName?: string, clientCategory?: SubStaffClientCategory) {
    const target = siteName.trim().toLowerCase();
    const rows = (await subStaffRepository.list({ siteName: siteName.trim() })).filter(
      (r) => r.siteName.trim().toLowerCase() === target
    );
    if (rows.length === 0) throw notFound("No staff records found for this project");
    const name = newName?.replace(/\s+/g, " ").trim();
    const renaming = Boolean(name && name !== rows[0].siteName);

    if (renaming) {
      const projectId = rows.find((r) => r.projectId)?.projectId ?? null;
      const clash = await projectRepository.findByNameCaseInsensitive(name!);
      if (clash && clash.id !== projectId) {
        throw badRequest(`A project named "${clash.name}" already exists — use Fix Duplicates to merge the two instead.`);
      }
      if (projectId) await projectService.update(projectId, { name: name! });
    }
    await subStaffRepository.updateManyIndividually(
      rows.map((r) => ({
        id: r.id,
        data: {
          ...(renaming ? { siteName: name! } : {}),
          ...(clientCategory ? { clientCategory } : {})
        }
      }))
    );
    return { updatedCount: rows.length, siteName: renaming ? name! : rows[0].siteName };
  },

  /**
   * One row per project/site with its contract period and current phase (Construction / DLP /
   * Completed) — so period corrections like a newly granted EOT can be made once per project instead of
   * opening every staff record on it. Period values come from the most common value across the
   * project's records; `mixed` flags fields where its records disagree.
   */
  async listProjectPeriods() {
    const rows = await subStaffRepository.list({});
    const bySite = new Map<string, typeof rows>();
    for (const row of rows) {
      const key = row.siteName.trim().toLowerCase();
      if (!key) continue;
      const list = bySite.get(key) ?? [];
      list.push(row);
      bySite.set(key, list);
    }

    const mostCommon = <T>(values: T[], keyOf: (v: T) => string) => {
      const counts = new Map<string, { value: T; count: number }>();
      for (const v of values) {
        const k = keyOf(v);
        const entry = counts.get(k) ?? { value: v, count: 0 };
        entry.count += 1;
        counts.set(k, entry);
      }
      const sorted = [...counts.values()].sort((a, b) => b.count - a.count);
      return { value: sorted[0].value, mixed: counts.size > 1 };
    };
    const dateKey = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

    const asOf = new Date();
    return [...bySite.values()]
      .map((list) => {
        const cons = mostCommon(list.map((r) => r.constructionPeriodMonths), String);
        const dlp = mostCommon(list.map((r) => r.dlpMonths), String);
        const eot = mostCommon(list.map((r) => r.eotMonths), String);
        const eotAppliesTo = mostCommon(list.map((r) => r.eotAppliesTo), String);
        const start = mostCommon(list.map((r) => r.startDate), dateKey);
        const lastBilled = mostCommon(list.map((r) => r.lastBilledDate), dateKey);
        const end = mostCommon(list.map((r) => r.endDate), dateKey);
        const representative = {
          ...list[0],
          constructionPeriodMonths: cons.value,
          dlpMonths: dlp.value,
          eotMonths: eot.value,
          eotAppliesTo: eotAppliesTo.value,
          startDate: start.value,
          lastBilledDate: lastBilled.value,
          endDate: end.value
        };
        const metrics = computeMetrics(representative, asOf);
        return {
          siteName: list[0].siteName,
          projectId: list[0].projectId,
          projectNumber: list[0].project?.projectNumber ?? null,
          clientCategory: list[0].clientCategory,
          staffCount: list.length,
          activeStaffCount: list.filter((r) => r.status === "ACTIVE").length,
          constructionPeriodMonths: cons.value,
          dlpMonths: dlp.value,
          eotMonths: eot.value,
          eotAppliesTo: eotAppliesTo.value,
          startDate: start.value,
          lastBilledDate: lastBilled.value,
          endDate: end.value,
          mixed: {
            constructionPeriodMonths: cons.mixed,
            dlpMonths: dlp.mixed,
            eotMonths: eot.mixed,
            eotAppliesTo: eotAppliesTo.mixed,
            startDate: start.mixed,
            lastBilledDate: lastBilled.mixed
          },
          currentPhase: metrics.currentPhase,
          billedMonthsTotal: metrics.billedMonthsTotal,
          remainingConsMonths: metrics.remainingConsMonths,
          remainingDlpMonths: metrics.remainingDlpMonths
        };
      })
      .sort((a, b) => a.siteName.localeCompare(b.siteName));
  },

  /**
   * Applies project-level period fields (Construction/DLP/EOT months, EOT window, Start / Last Billed
   * Date) to every staff record on one site at once. Only the fields sent are changed. Each record's
   * Total Period and End Date are re-derived the same way the single-record form does. If `mmEot` is
   * given, it's set on every record and its Total MM recomputed — for EOTs that also grant each staff
   * member extra man-months.
   */
  async updateProjectPeriod(
    siteName: string,
    fields: {
      constructionPeriodMonths?: number;
      dlpMonths?: number;
      eotMonths?: number;
      eotAppliesTo?: SubStaffEotAppliesTo;
      startDate?: string | null;
      lastBilledDate?: string | null;
      lastBilledMonth?: string | null;
      mmEot?: number;
      mmEotConstruction?: number;
      mmEotDlp?: number;
    }
  ) {
    const target = siteName.trim().toLowerCase();
    if (!target) throw badRequest("Project name is required");
    const rows = (await subStaffRepository.list({ siteName: siteName.trim() })).filter(
      (r) => r.siteName.trim().toLowerCase() === target
    );
    if (rows.length === 0) throw notFound("No staff records found for this project");

    const startDate = parseDateField(fields.startDate);
    const lastBilledDate = parseDateField(fields.lastBilledDate);
    const lastBilledMonth = parseDateField(fields.lastBilledMonth);

    await subStaffRepository.updateManyIndividually(
      rows.map((row) => {
        const cons = fields.constructionPeriodMonths ?? row.constructionPeriodMonths;
        const dlp = fields.dlpMonths ?? row.dlpMonths;
        const eot = fields.eotMonths ?? row.eotMonths;
        const totalPeriodMonths = round2(cons + dlp + eot);
        const effectiveStart = startDate === undefined ? row.startDate : startDate;
        const periodChanged =
          fields.constructionPeriodMonths !== undefined ||
          fields.dlpMonths !== undefined ||
          fields.eotMonths !== undefined ||
          startDate !== undefined;
        const data: Prisma.SubStaffAssignmentUncheckedUpdateInput = {
          constructionPeriodMonths: round2(cons),
          dlpMonths: round2(dlp),
          eotMonths: round2(eot),
          totalPeriodMonths
        };
        if (fields.eotAppliesTo) data.eotAppliesTo = fields.eotAppliesTo;
        if (startDate !== undefined) data.startDate = startDate;
        if (lastBilledDate !== undefined) data.lastBilledDate = lastBilledDate;
        if (lastBilledMonth !== undefined) data.lastBilledMonth = lastBilledMonth;
        if (periodChanged) {
          const computedEnd = defaultEndDate(effectiveStart, totalPeriodMonths);
          if (computedEnd) data.endDate = computedEnd;
        }
        if (fields.mmEot !== undefined || fields.mmEotConstruction !== undefined || fields.mmEotDlp !== undefined) {
          const split = resolveEotSplit(
            {
              mmEot: fields.mmEot,
              mmEotConstruction: fields.mmEotConstruction,
              mmEotDlp: fields.mmEotDlp,
              eotAppliesTo: fields.eotAppliesTo
            },
            row
          );
          const cons = round2(split.mmEotConstruction ?? row.mmEotConstruction);
          const dlp = round2(split.mmEotDlp ?? row.mmEotDlp);
          data.mmEotConstruction = cons;
          data.mmEotDlp = dlp;
          data.mmEot = round2(cons + dlp);
          data.totalMm = round2((row.mmConstruction || 0) + (row.mmDlp || 0) + cons + dlp);
        }
        return { id: row.id, data };
      })
    );
    return { updatedCount: rows.length };
  }
};
