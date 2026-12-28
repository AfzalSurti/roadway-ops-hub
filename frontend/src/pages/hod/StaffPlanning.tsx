import { useMemo, useState, type ReactNode } from "react";
import { useUrlTab } from "@/hooks/useUrlTab";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Download, Loader2, Maximize2, Search, Users } from "lucide-react";
import { api } from "@/lib/api";
import type { SubStaffClashReport, SubStaffClientCategory } from "@/lib/domain";
import { buildStaffOutcomes, type ClientFilter, type PersonStatus } from "@/lib/staff-outcomes";
import { downloadAllStaffPlanReport, downloadClashReport } from "@/lib/sub-staff-pdf";
import { formatScheduleRange } from "@/lib/sub-staff-ui";
import { PageWrapper } from "@/components/PageWrapper";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ClashBoardDialog } from "@/components/substaff/ClashBoardDialog";
import { LossReportDialog } from "@/components/substaff/LossReportDialog";
import { ProjectProfileDialog } from "@/components/substaff/ProjectProfileDialog";
import { StaffProfileDialog } from "@/components/substaff/StaffProfileDialog";
import { PhaseBadge } from "@/components/substaff/SubStaffPlanTable";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];
const CLIENTS: SubStaffClientCategory[] = ["MORTH", "NHAI", "NH_DIVISION", "OTHER"];
const CLIENT_NAME: Record<ClientFilter, string> = {
  ALL: "All Clients",
  MORTH: "MORTH",
  NHAI: "NHAI",
  NH_DIVISION: "NH Division",
  OTHER: "Other"
};
const STATUS: Record<PersonStatus, { label: string; tone: string }> = {
  over: { label: "Overloaded", tone: "text-red-600 dark:text-red-400" },
  ok: { label: "Covered", tone: "text-sky-700 dark:text-sky-300" },
  free: { label: "Free for deployment", tone: "text-emerald-700 dark:text-emerald-400" }
};
const AMBER = "text-amber-700 dark:text-amber-400";
const RED = STATUS.over.tone;
const GREEN = STATUS.free.tone;
/** A running project with nothing billed for longer than this is flagged. */
const BILLING_LATE_DAYS = 60;

const num = (value: number, digits = 1) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: digits }).format(value || 0);
const rupees = (value: number) => `₹${num(value, 0)}`;

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

type Column = { label: string; right?: boolean };

function DataTable({ columns, minWidth, empty, children }: { columns: Column[]; minWidth: number; empty?: string; children: ReactNode }) {
  return (
    <div className="overflow-auto max-h-[70vh] rounded-xl border border-border/40">
      <table className="w-full text-sm" style={{ minWidth }}>
        <thead className="sticky top-0 z-10 bg-secondary text-xs text-muted-foreground">
          <tr>
            {columns.map((c) => (
              <th key={c.label} scope="col" className={`p-3 font-medium ${c.right ? "text-right" : "text-left"}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      {empty ? <p className="p-8 text-center text-sm text-muted-foreground">{empty}</p> : null}
    </div>
  );
}

const rowClass = "border-t border-border/20 hover:bg-secondary/20";

function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="font-medium text-left underline underline-offset-2 hover:text-primary" onClick={onClick}>
      {children}
    </button>
  );
}

/**
 * Staff Planning for HOD: the results of what Accounts plans — who is where, who is overloaded or free,
 * which posts are empty and what money is at risk. View only; the same plan data and popups as Accounts,
 * with nothing to add or edit.
 */
export default function HodStaffPlanning() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [client, setClient] = useState<ClientFilter>("ALL");
  const [tab, setTab] = useUrlTab<string>("overview");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<PersonStatus | "ALL">("ALL");
  const [showBoard, setShowBoard] = useState(false);
  const [showLoss, setShowLoss] = useState(false);
  const [staff, setStaff] = useState<{ name: string; client?: SubStaffClientCategory } | null>(null);
  const [project, setProject] = useState<string | null>(null);

  const plan = useQuery({ queryKey: ["sub-staff-plan", year, month], queryFn: () => api.getSubStaffPlan(year, month) });
  const periods = useQuery({ queryKey: ["sub-staff-project-periods"], queryFn: () => api.getSubStaffProjectPeriods() });
  const clashes = useQuery({ queryKey: ["sub-staff-clashes"], queryFn: () => api.getSubStaffClashes() });
  const roster = useQuery({ queryKey: ["tpi-roster"], queryFn: () => api.getTpiRoster() });

  const planRows = useMemo(() => plan.data ?? [], [plan.data]);
  const periodRows = useMemo(() => periods.data ?? [], [periods.data]);
  const outcome = useMemo(() => buildStaffOutcomes(planRows, periodRows, client), [planRows, periodRows, client]);
  const perClient = useMemo(
    () => CLIENTS.map((c) => ({ client: c, ...buildStaffOutcomes(planRows, periodRows, c).totals })),
    [planRows, periodRows]
  );
  const visibleClashes = (clashes.data?.clashes ?? []).filter((c) => client === "ALL" || c.clientCategory === client);

  const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;
  const loading = plan.isLoading || periods.isLoading;
  const error = plan.error ?? periods.error;
  const { totals } = outcome;
  const balanceMm = totals.totalMm - totals.usedMm;

  const q = search.trim().toLowerCase();
  const matches = (...values: string[]) => !q || values.some((v) => v.toLowerCase().includes(q));
  const people = outcome.people.filter(
    (p) =>
      (status === "ALL" || p.status === status) &&
      matches(p.staffName, ...p.designations, ...p.rows.map((r) => r.assignment.siteName))
  );
  const projects = outcome.projects.filter((p) => matches(p.siteName, p.period?.projectNumber ?? ""));
  const openPositions = outcome.openPositions.filter((r) =>
    matches(r.assignment.siteName, r.assignment.designation, r.assignment.staffName)
  );
  const members = (roster.data ?? []).filter((m) =>
    matches(m.name, m.designation, ...m.assignments.map((a) => a.siteName))
  );

  const topLoss = outcome.projects
    .filter((p) => p.lossAmount > 0)
    .sort((a, b) => b.lossAmount - a.lossAmount)
    .slice(0, 6);
  const billingLate = outcome.projects
    .filter((p) => p.period && p.period.currentPhase !== "COMPLETED" && p.staffCount > 0)
    .map((p) => {
      const last = p.period?.lastBilledDate;
      return { project: p, last, days: last ? Math.floor((Date.now() - new Date(last).getTime()) / 86_400_000) : Infinity };
    })
    .filter((p) => p.days > BILLING_LATE_DAYS)
    .sort((a, b) => b.days - a.days);

  const openStaff = (next: PersonStatus | "ALL") => {
    setStatus(next);
    setTab("staff");
  };
  const openClashStaff = (clash: SubStaffClashReport["clashes"][number]) =>
    setStaff({ name: clash.staffName, client: clash.clientCategory });

  const tiles: Array<{ label: string; value: string; hint: string; tone?: string; onClick: () => void }> = [
    { label: "Staff deployed", value: num(totals.staff, 0), hint: "people on site", onClick: () => openStaff("ALL") },
    { label: "Running projects", value: num(totals.runningProjects, 0), hint: `of ${outcome.projects.length}`, onClick: () => setTab("projects") },
    { label: "Open positions", value: num(totals.openPositions, 0), hint: "posts without a person", tone: AMBER, onClick: () => setTab("open") },
    { label: "Overloaded staff", value: num(totals.overloaded, 0), hint: "need more than 30 days", tone: RED, onClick: () => openStaff("over") },
    { label: "Free staff", value: num(totals.free, 0), hint: "can be deployed elsewhere", tone: GREEN, onClick: () => openStaff("free") },
    { label: "Balance MM", value: num(balanceMm), hint: `of ${num(totals.totalMm)} contracted`, onClick: () => setTab("projects") },
    {
      label: "Potential loss",
      value: rupees(totals.lossAmount),
      hint: "click for reasons and solution",
      tone: totals.lossAmount > 0 ? RED : GREEN,
      onClick: () => setShowLoss(true)
    }
  ];

  return (
    <PageWrapper>
      <div className="page-header flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="page-title inline-flex items-center gap-2">
            <Users className="h-6 w-6" /> Staff Planning
          </h1>
          <p className="page-subtitle">Where staff are deployed, who is overloaded or free, and what needs attention (read-only).</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
            <SelectTrigger className="w-36" aria-label="Month">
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
          <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
            <SelectTrigger className="w-24" aria-label="Year">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: 6 }, (_, i) => now.getFullYear() - 1 + i).map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            className="gap-1.5"
            disabled={loading || planRows.length === 0}
            onClick={() =>
              downloadAllStaffPlanReport(
                year,
                month,
                [...outcome.people.map((p) => p.rows), ...outcome.openPositions.map((r) => [r])],
                CLIENT_NAME[client]
              )
            }
          >
            <Download className="h-4 w-4" /> Staff Plan PDF
          </Button>
        </div>
      </div>

      <Tabs value={client} onValueChange={(v) => setClient(v as ClientFilter)} className="mb-4">
        <TabsList className="flex w-full flex-wrap h-auto">
          {(["ALL", ...CLIENTS] as ClientFilter[]).map((c) => (
            <TabsTrigger key={c} value={c} className="flex-1">
              {CLIENT_NAME[c]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {error ? (
        <p className="glass-panel p-6 text-sm text-destructive">
          Could not load staff planning: {error instanceof Error ? error.message : "please try again"}
        </p>
      ) : loading ? (
        <p className="glass-panel p-6 text-sm text-muted-foreground inline-flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading staff planning...
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3 mb-4">
            {tiles.map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={t.onClick}
                className="glass-panel p-3 text-left transition-colors hover:bg-secondary/40"
              >
                <span className="block text-xs text-muted-foreground">{t.label}</span>
                <span className={`block text-xl font-semibold tabular-nums ${t.tone ?? ""}`}>{t.value}</span>
                <span className="block text-[11px] text-muted-foreground">{t.hint}</span>
              </button>
            ))}
          </div>

          {visibleClashes.length > 0 ? (
            <button
              type="button"
              onClick={() => setShowBoard(true)}
              className={`mb-4 w-full rounded-xl border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-left text-sm font-semibold inline-flex items-center gap-2 hover:bg-amber-500/10 ${AMBER}`}
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {visibleClashes.length} staff member(s) on multiple designations/sites
              <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-medium">
                View all <Maximize2 className="h-3.5 w-3.5" />
              </span>
            </button>
          ) : null}

          <Tabs value={tab} onValueChange={setTab}>
            <div className="flex flex-wrap items-center gap-3">
              <TabsList className="flex-wrap h-auto">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="staff">Staff ({outcome.people.length})</TabsTrigger>
                <TabsTrigger value="projects">Projects ({outcome.projects.length})</TabsTrigger>
                <TabsTrigger value="open">Open Positions ({outcome.openPositions.length})</TabsTrigger>
                <TabsTrigger value="roster">TPI Staff ({roster.data?.length ?? "…"})</TabsTrigger>
              </TabsList>
              {tab !== "overview" ? (
                <div className="relative w-full sm:w-72 sm:ml-auto">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="pl-9"
                    aria-label="Search staff, project or designation"
                    placeholder="Search staff, project or designation..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              ) : null}
            </div>

            <TabsContent value="overview" className="space-y-4 pt-3">
              <section className="glass-panel p-4 space-y-3">
                <h2 className="text-sm font-semibold">Client-wise summary — {monthLabel}</h2>
                <DataTable
                  minWidth={900}
                  columns={[
                    { label: "Client" },
                    { label: "Running Projects", right: true },
                    { label: "Staff", right: true },
                    { label: "Open Positions", right: true },
                    { label: "Overloaded", right: true },
                    { label: "Free", right: true },
                    { label: "Total MM", right: true },
                    { label: "Used MM", right: true },
                    { label: "Balance MM", right: true },
                    { label: "Potential Loss", right: true }
                  ]}
                >
                  {perClient
                    .filter((c) => client === "ALL" || c.client === client)
                    .map((c) => (
                      <tr key={c.client} className={`${rowClass} tabular-nums`}>
                        <td className="p-3">
                          <LinkButton onClick={() => setClient(c.client)}>{CLIENT_NAME[c.client]}</LinkButton>
                        </td>
                        <td className="p-3 text-right">{c.runningProjects}</td>
                        <td className="p-3 text-right">{c.staff}</td>
                        <td className="p-3 text-right">{c.openPositions}</td>
                        <td className={`p-3 text-right ${c.overloaded ? RED : ""}`}>{c.overloaded}</td>
                        <td className={`p-3 text-right ${c.free ? GREEN : ""}`}>{c.free}</td>
                        <td className="p-3 text-right">{num(c.totalMm)}</td>
                        <td className="p-3 text-right">{num(c.usedMm)}</td>
                        <td className="p-3 text-right font-medium">{num(c.totalMm - c.usedMm)}</td>
                        <td className={`p-3 text-right ${c.lossAmount > 0 ? RED : ""}`}>{rupees(c.lossAmount)}</td>
                      </tr>
                    ))}
                </DataTable>
                <p className="text-xs text-muted-foreground">
                  A person on two clients' sites is counted once under each client, as each client is planned on its own 30 days.
                </p>
              </section>

              <div className="grid gap-4 lg:grid-cols-2">
                <section className="glass-panel p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold">Highest potential loss</h2>
                      <p className="text-xs text-muted-foreground">Man-months that can't be used before the project period ends.</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setShowLoss(true)}>
                      Reasons &amp; solution
                    </Button>
                  </div>
                  <ul className="divide-y divide-border/20">
                    {topLoss.map((p) => (
                      <li key={p.key} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <LinkButton onClick={() => setProject(p.siteName)}>{p.siteName}</LinkButton>
                        <span className={`tabular-nums font-medium ${RED}`}>{rupees(p.lossAmount)}</span>
                      </li>
                    ))}
                    {topLoss.length === 0 ? <li className="py-2 text-sm text-muted-foreground">No potential loss this month.</li> : null}
                  </ul>
                </section>
                <section className="glass-panel p-4 space-y-3">
                  <div>
                    <h2 className="text-sm font-semibold">Billing pending ({billingLate.length})</h2>
                    <p className="text-xs text-muted-foreground">
                      Running projects not billed in the last {BILLING_LATE_DAYS} days, or with no last billed date.
                    </p>
                  </div>
                  <ul className="divide-y divide-border/20 max-h-72 overflow-auto">
                    {billingLate.map(({ project: p, last, days }) => (
                      <li key={p.key} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <LinkButton onClick={() => setProject(p.siteName)}>{p.siteName}</LinkButton>
                        <span className={`text-right text-xs tabular-nums ${AMBER}`}>
                          {last ? `${days} days · last ${formatDate(last)}` : "No billing date"}
                        </span>
                      </li>
                    ))}
                    {billingLate.length === 0 ? <li className="py-2 text-sm text-muted-foreground">All running projects are billed up to date.</li> : null}
                  </ul>
                </section>
              </div>
            </TabsContent>

            <TabsContent value="staff" className="glass-panel p-4 space-y-3 mt-3">
              <div className="flex flex-wrap gap-2">
                {(["ALL", "over", "ok", "free"] as const).map((s) => (
                  <Button key={s} size="sm" variant={status === s ? "default" : "outline"} aria-pressed={status === s} onClick={() => setStatus(s)}>
                    {s === "ALL" ? "All" : STATUS[s].label} ({s === "ALL" ? outcome.people.length : outcome.people.filter((p) => p.status === s).length})
                  </Button>
                ))}
              </div>
              <DataTable
                minWidth={1100}
                empty={people.length ? undefined : "No staff match."}
                columns={[
                  { label: "Staff Name" },
                  { label: "Client" },
                  { label: "Designation" },
                  { label: "Sites" },
                  { label: "Days Needed", right: true },
                  { label: "Days Planned", right: true },
                  { label: "Balance MM", right: true },
                  { label: "Potential Loss", right: true },
                  { label: "Status" }
                ]}
              >
                {people.map((p) => (
                  <tr key={p.key} className={`${rowClass} align-top`}>
                    <td className="p-3">
                      <LinkButton onClick={() => setStaff({ name: p.staffName, client: p.client })}>{p.staffName}</LinkButton>
                    </td>
                    <td className="p-3">
                      <Badge variant="outline" className="whitespace-nowrap">{CLIENT_NAME[p.client]}</Badge>
                    </td>
                    <td className="p-3 text-xs">{p.designations.join(", ") || "—"}</td>
                    <td className="p-3 text-xs max-w-md">
                      <span className="font-medium">{p.rows.length}</span>
                      <span className="text-muted-foreground"> · {p.rows.map((r) => r.assignment.siteName || "—").join(", ")}</span>
                    </td>
                    <td className="p-3 text-right tabular-nums">{num(p.daysNeeded)}</td>
                    <td className="p-3 text-right tabular-nums">{num(p.daysPlanned)}</td>
                    <td className={`p-3 text-right tabular-nums ${p.balanceMm < 0 ? RED : ""}`}>{num(p.balanceMm, 2)}</td>
                    <td className={`p-3 text-right tabular-nums ${p.lossAmount > 0 ? RED : ""}`}>{p.lossAmount > 0 ? rupees(p.lossAmount) : "—"}</td>
                    <td className={`p-3 text-xs font-medium ${STATUS[p.status].tone}`}>{STATUS[p.status].label}</td>
                  </tr>
                ))}
              </DataTable>
            </TabsContent>

            <TabsContent value="projects" className="glass-panel p-4 mt-3">
              <DataTable
                minWidth={1250}
                empty={projects.length ? undefined : "No projects match."}
                columns={[
                  { label: "Project" },
                  { label: "Client" },
                  { label: "Phase (today)" },
                  { label: "Staff", right: true },
                  { label: "Open Posts", right: true },
                  { label: "Days Planned", right: true },
                  { label: "Constr. Left (Months)", right: true },
                  { label: "DLP Left (Months)", right: true },
                  { label: "Last Billed" },
                  { label: "Total MM", right: true },
                  { label: "Used MM", right: true },
                  { label: "Balance MM", right: true },
                  { label: "Potential Loss", right: true }
                ]}
              >
                {projects.map((p) => (
                  <tr key={p.key} className={`${rowClass} tabular-nums`}>
                    <td className="p-3">
                      <LinkButton onClick={() => setProject(p.siteName)}>{p.siteName}</LinkButton>
                      <span className="block text-xs text-muted-foreground">{p.period?.projectNumber || "—"}</span>
                    </td>
                    <td className="p-3">
                      <Badge variant="outline" className="whitespace-nowrap">{CLIENT_NAME[p.client]}</Badge>
                    </td>
                    <td className="p-3">{p.period ? <PhaseBadge phase={p.period.currentPhase} /> : "—"}</td>
                    <td className="p-3 text-right">{p.staffCount}</td>
                    <td className={`p-3 text-right ${p.openCount ? AMBER : ""}`}>{p.openCount}</td>
                    <td className="p-3 text-right">{num(p.daysPlanned)}</td>
                    <td className="p-3 text-right">{p.period ? num(p.period.remainingConsMonths) : "—"}</td>
                    <td className="p-3 text-right">{p.period ? num(p.period.remainingDlpMonths) : "—"}</td>
                    <td className="p-3 whitespace-nowrap">{formatDate(p.period?.lastBilledDate)}</td>
                    <td className="p-3 text-right">{num(p.totalMm)}</td>
                    <td className="p-3 text-right">{num(p.usedMm)}</td>
                    <td className="p-3 text-right font-medium">{num(p.totalMm - p.usedMm)}</td>
                    <td className={`p-3 text-right ${p.lossAmount > 0 ? RED : ""}`}>{p.lossAmount > 0 ? rupees(p.lossAmount) : "—"}</td>
                  </tr>
                ))}
              </DataTable>
            </TabsContent>

            <TabsContent value="open" className="glass-panel p-4 mt-3">
              <DataTable
                minWidth={1000}
                empty={openPositions.length ? undefined : "No open positions match."}
                columns={[
                  { label: "Designation" },
                  { label: "Project" },
                  { label: "Client" },
                  { label: "Why it's open" },
                  { label: "Phase" },
                  { label: "Days Needed / Month", right: true },
                  { label: "Dates" },
                  { label: "Balance MM", right: true },
                  { label: "Months Left", right: true },
                  { label: "Rate", right: true }
                ]}
              >
                {openPositions.map((r) => (
                  <tr key={r.assignment.id} className={`${rowClass} tabular-nums`}>
                    <td className="p-3 font-medium">{r.assignment.designation || "—"}</td>
                    <td className="p-3">
                      <LinkButton onClick={() => setProject(r.assignment.siteName)}>{r.assignment.siteName || "—"}</LinkButton>
                    </td>
                    <td className="p-3">
                      <Badge variant="outline" className="whitespace-nowrap">{CLIENT_NAME[r.assignment.clientCategory]}</Badge>
                    </td>
                    <td className={`p-3 text-xs ${AMBER}`}>{r.assignment.status === "LEFT" ? `${r.assignment.staffName} left` : "To be named"}</td>
                    <td className="p-3"><PhaseBadge phase={r.metrics.currentPhase} /></td>
                    <td className="p-3 text-right">{num(Math.min(30, r.metrics.suggestedDaysPerMonth))}</td>
                    <td className="p-3 whitespace-nowrap">{r.schedule ? formatScheduleRange(r.schedule) : "—"}</td>
                    <td className="p-3 text-right">{num(r.assignment.totalMm - r.assignment.usedMm, 2)}</td>
                    <td className="p-3 text-right">{num(r.metrics.phaseRemainingMonths)}</td>
                    <td className="p-3 text-right">{rupees(r.assignment.rate)}</td>
                  </tr>
                ))}
              </DataTable>
            </TabsContent>

            <TabsContent value="roster" className="glass-panel p-4 space-y-3 mt-3">
              <p className="text-xs text-muted-foreground">
                All company staff and the sites they are on, across every client. {(roster.data ?? []).filter((m) => m.projectCount === 0).length} are
                not on any project.
              </p>
              <DataTable
                minWidth={800}
                empty={roster.isLoading ? "Loading..." : roster.isError ? "Could not load the TPI staff list." : members.length ? undefined : "No staff match."}
                columns={[{ label: "#" }, { label: "Name" }, { label: "Designation" }, { label: "Projects", right: true }, { label: "Sites" }]}
              >
                {members.map((m) => {
                  const active = m.assignments.filter((a) => a.status === "ACTIVE");
                  return (
                    <tr key={m.id} className={rowClass}>
                      <td className="p-3 text-muted-foreground tabular-nums">{m.srNo ?? "—"}</td>
                      <td className="p-3">
                        {active.length ? (
                          <LinkButton onClick={() => setStaff({ name: m.name })}>{m.name}</LinkButton>
                        ) : (
                          <span className="font-medium">{m.name}</span>
                        )}
                      </td>
                      <td className="p-3 text-xs">{m.designation || "—"}</td>
                      <td className="p-3 text-right tabular-nums">{m.projectCount}</td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {active.length ? active.map((a) => a.siteName).join(", ") : "Not on any project"}
                      </td>
                    </tr>
                  );
                })}
              </DataTable>
            </TabsContent>
          </Tabs>
        </>
      )}

      {/* Before the profile popups, which open on top of it. */}
      <ClashBoardDialog
        open={showBoard}
        onClose={() => setShowBoard(false)}
        clashes={clashes.data?.clashes ?? []}
        planRows={planRows}
        loadingPlan={plan.isLoading}
        monthLabel={monthLabel}
        client={client}
        onClientChange={setClient}
        onOpenStaff={openClashStaff}
        onOpenProject={setProject}
        onDownloadReport={() =>
          downloadClashReport(
            year,
            month,
            // With every client shown, a person can appear once per client — label them apart.
            visibleClashes.map((c) => (client === "ALL" ? { ...c, staffName: `${c.staffName} (${CLIENT_NAME[c.clientCategory]})` } : c)),
            client === "ALL" ? planRows : planRows.filter((r) => r.assignment.clientCategory === client),
            client === "ALL" ? "All clients" : CLIENT_NAME[client]
          )
        }
      />
      <LossReportDialog
        open={showLoss}
        onClose={() => setShowLoss(false)}
        year={year}
        month={month}
        monthLabel={monthLabel}
        client={client}
        clientLabel={CLIENT_NAME[client]}
        onOpenProject={setProject}
      />
      {/* Keyed by month so a popup opens on the month being looked at here. */}
      <StaffProfileDialog
        key={`staff-${year}-${month}`}
        readOnly
        staffName={staff?.name ?? null}
        clientCategory={staff?.client}
        onClose={() => setStaff(null)}
        initialYear={year}
        initialMonth={month}
      />
      <ProjectProfileDialog
        key={`project-${year}-${month}`}
        readOnly
        projectName={project}
        onClose={() => setProject(null)}
        initialYear={year}
        initialMonth={month}
      />
    </PageWrapper>
  );
}
