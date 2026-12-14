import type { SubStaffClientCategory, SubStaffPlanRow, SubStaffProjectPeriod } from "@/lib/domain";
import { isOpenSlotName } from "@/lib/sub-staff-ui";
import { siteVerdict } from "@/lib/sub-staff-pdf";

export type ClientFilter = SubStaffClientCategory | "ALL";
export type PersonStatus = "over" | "ok" | "free";

/** One real person on one client's sites — each client is planned on its own 30 days. */
export type PersonOutcome = {
  key: string;
  staffName: string;
  client: SubStaffClientCategory;
  rows: SubStaffPlanRow[];
  designations: string[];
  daysNeeded: number;
  daysPlanned: number;
  balanceMm: number;
  lossAmount: number;
  status: PersonStatus;
};

export type ProjectOutcome = {
  key: string;
  siteName: string;
  client: SubStaffClientCategory;
  period: SubStaffProjectPeriod | undefined;
  staffCount: number;
  openCount: number;
  daysPlanned: number;
  totalMm: number;
  usedMm: number;
  lossAmount: number;
};

const key = (value: string) => value.trim().toLowerCase();
const planned = (r: SubStaffPlanRow) => r.plannedDaysConstruction + r.plannedDaysDlp;
const loss = (r: SubStaffPlanRow) => r.metrics.lossAmountConstruction + r.metrics.lossAmountDlp;
const sum = <T>(items: T[], pick: (item: T) => number) => items.reduce((total, item) => total + pick(item), 0);

/** A post without a person: a TO BE NAME row, or someone Left whose designation is still needed. */
export function isVacantRow(r: SubStaffPlanRow) {
  return r.assignment.status === "LEFT" || isOpenSlotName(r.assignment.staffName);
}

/**
 * The month's plan turned into results — people, projects and open positions for one client (or all).
 * Built from the same plan rows as the Accounts Planning tab, so the numbers match what they see.
 */
export function buildStaffOutcomes(allRows: SubStaffPlanRow[], periods: SubStaffProjectPeriod[], client: ClientFilter) {
  const rows = allRows.filter((r) => client === "ALL" || r.assignment.clientCategory === client);

  const byPerson = new Map<string, SubStaffPlanRow[]>();
  for (const r of rows) {
    if (isVacantRow(r)) continue;
    const k = `${r.assignment.clientCategory}|${key(r.assignment.staffName)}`;
    byPerson.set(k, [...(byPerson.get(k) ?? []), r]);
  }
  const people: PersonOutcome[] = [...byPerson].map(([k, list]) => {
    const verdicts = list.map(siteVerdict);
    const daysNeeded = sum(verdicts, (v) => v.needed);
    return {
      key: k,
      staffName: list[0].assignment.staffName,
      client: list[0].assignment.clientCategory,
      rows: list,
      designations: [...new Set(list.map((r) => r.assignment.designation).filter(Boolean))],
      daysNeeded,
      daysPlanned: sum(list, planned),
      balanceMm: sum(list, (r) => r.assignment.totalMm - r.assignment.usedMm),
      lossAmount: sum(list, loss),
      status: daysNeeded <= 0 ? "free" : verdicts.some((v) => v.verdict.startsWith("Replace")) ? "over" : "ok"
    };
  });
  people.sort((a, b) => a.staffName.localeCompare(b.staffName) || a.client.localeCompare(b.client));

  // Posts still needed this month — a finished project's empty post isn't one.
  const openPositions = rows
    .filter((r) => isVacantRow(r) && r.metrics.currentPhase !== "COMPLETED")
    .sort((a, b) => b.metrics.suggestedDaysPerMonth - a.metrics.suggestedDaysPerMonth);

  const bySite = new Map<string, SubStaffPlanRow[]>();
  for (const r of rows) {
    const k = key(r.assignment.siteName);
    if (k) bySite.set(k, [...(bySite.get(k) ?? []), r]);
  }
  const periodBySite = new Map(periods.map((p) => [key(p.siteName), p]));
  // Projects whose people have all left still count — they come from the project list, not the plan.
  for (const p of periods) {
    if ((client === "ALL" || p.clientCategory === client) && !bySite.has(key(p.siteName))) bySite.set(key(p.siteName), []);
  }
  const projects: ProjectOutcome[] = [...bySite].map(([k, list]) => {
    const period = periodBySite.get(k);
    return {
      key: k,
      siteName: list[0]?.assignment.siteName ?? period?.siteName ?? k,
      client: list[0]?.assignment.clientCategory ?? period?.clientCategory ?? "OTHER",
      period,
      staffCount: new Set(list.filter((r) => !isVacantRow(r)).map((r) => key(r.assignment.staffName))).size,
      openCount: list.filter((r) => isVacantRow(r) && r.metrics.currentPhase !== "COMPLETED").length,
      daysPlanned: sum(list, planned),
      totalMm: sum(list, (r) => r.assignment.totalMm),
      usedMm: sum(list, (r) => r.assignment.usedMm),
      lossAmount: sum(list, loss)
    };
  });
  projects.sort((a, b) => a.siteName.localeCompare(b.siteName));

  return {
    people,
    openPositions,
    projects,
    totals: {
      // A person on NHAI and MORTH sites is two entries in `people` but one member of staff.
      staff: new Set(people.map((p) => key(p.staffName))).size,
      runningProjects: projects.filter((p) => p.period?.currentPhase !== "COMPLETED").length,
      openPositions: openPositions.length,
      overloaded: people.filter((p) => p.status === "over").length,
      free: people.filter((p) => p.status === "free").length,
      totalMm: sum(rows, (r) => r.assignment.totalMm),
      usedMm: sum(rows, (r) => r.assignment.usedMm),
      lossAmount: sum(rows, loss)
    }
  };
}
