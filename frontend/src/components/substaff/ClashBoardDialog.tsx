import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Loader2, Search, Sparkles, UserCheck, Users } from "lucide-react";
import type { SubStaffClashReport, SubStaffClientCategory, SubStaffPlanRow } from "@/lib/domain";
import { siteVerdict } from "@/lib/sub-staff-pdf";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type ClientFilter = SubStaffClientCategory | "ALL";
type Clash = SubStaffClashReport["clashes"][number];
type Status = "over" | "ok" | "free";

const CLIENT_TABS: Array<{ value: ClientFilter; label: string }> = [
  { value: "ALL", label: "All Clients" },
  { value: "MORTH", label: "MORTH" },
  { value: "NHAI", label: "NHAI" },
  { value: "NH_DIVISION", label: "NH Division" },
  { value: "OTHER", label: "Other" }
];
const CLIENT_NAME = Object.fromEntries(CLIENT_TABS.map((t) => [t.value, t.label])) as Record<ClientFilter, string>;

const STATUS: Record<Status, { label: string; text: string; bar: string }> = {
  over: { label: "Overloaded", text: "text-red-600 dark:text-red-400", bar: "bg-red-500" },
  ok: { label: "Manageable", text: "text-sky-700 dark:text-sky-300", bar: "bg-sky-500" },
  free: { label: "Free for deployment", text: "text-emerald-700 dark:text-emerald-400", bar: "bg-emerald-500" }
};
const STATUS_ORDER: Record<Status, number> = { over: 0, free: 1, ok: 2 };

/**
 * Full-screen view of everyone on multiple designations/sites: the numbers on top, then one table row
 * per person per client. The client tabs are the page's own filter, so changing the client here or on
 * the page keeps both in step. Days and status come from the same verdict as the report PDF.
 */
export function ClashBoardDialog({
  open,
  onClose,
  clashes,
  planRows,
  loadingPlan,
  monthLabel,
  client,
  onClientChange,
  onOpenStaff,
  onOpenProject,
  onOpenSolution,
  onDownloadReport
}: {
  open: boolean;
  onClose: () => void;
  /** Every client's clashes — filtered here by `client`, so the tabs can show each client's count. */
  clashes: Clash[];
  planRows: SubStaffPlanRow[];
  loadingPlan: boolean;
  monthLabel: string;
  client: ClientFilter;
  onClientChange: (client: ClientFilter) => void;
  onOpenStaff: (clash: Clash) => void;
  onOpenProject: (siteName: string) => void;
  /** AI solution — omit for a view-only board. */
  onOpenSolution?: (clash: Clash) => void;
  onDownloadReport: () => void;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<Status | "ALL">("ALL");

  const people = useMemo(() => {
    const planById = new Map(planRows.map((r) => [r.assignment.id, r]));
    return clashes.map((clash) => {
      const sites = clash.assignments.map((a) => {
        const row = planById.get(a.id);
        return { ...a, verdict: row ? siteVerdict(row) : null };
      });
      const needed = sites.reduce((sum, s) => sum + (s.verdict?.needed ?? 0), 0);
      const planned = sites.reduce((sum, s) => sum + (s.verdict?.given ?? 0), 0);
      const status: Status =
        needed <= 0 ? "free" : sites.some((s) => s.verdict?.verdict.startsWith("Replace")) ? "over" : "ok";
      return {
        clash,
        sites,
        needed,
        planned,
        status,
        designations: [...new Set(clash.assignments.map((a) => a.designation).filter(Boolean))]
      };
    });
  }, [clashes, planRows]);

  const forClient = people.filter((p) => client === "ALL" || p.clash.clientCategory === client);
  const count = (status: Status) => forClient.filter((p) => p.status === status).length;
  const q = search.trim().toLowerCase();
  const visible = forClient
    .filter((p) => statusFilter === "ALL" || p.status === statusFilter)
    .filter(
      (p) =>
        !q ||
        p.clash.staffName.toLowerCase().includes(q) ||
        p.clash.assignments.some((a) => a.siteName.toLowerCase().includes(q) || a.designation.toLowerCase().includes(q))
    )
    .sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        b.needed - a.needed ||
        a.clash.staffName.localeCompare(b.clash.staffName)
    );

  const tiles: Array<{ value: Status | "ALL"; label: string; icon: typeof Users; tone: string }> = [
    { value: "ALL", label: "Staff on multiple sites", icon: Users, tone: "text-amber-700 dark:text-amber-400" },
    { value: "over", label: "Overloaded — need a replacement", icon: AlertTriangle, tone: STATUS.over.text },
    { value: "ok", label: "Manageable within 30 days", icon: CheckCircle2, tone: STATUS.ok.text },
    { value: "free", label: "Free for deployment", icon: UserCheck, tone: STATUS.free.text }
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex flex-col w-screen max-w-none h-[100dvh] max-h-none overflow-y-auto lg:overflow-hidden gap-4 p-4 sm:p-6 sm:rounded-none">
        <DialogHeader className="pr-10">
          <DialogTitle>Staff on multiple designations / sites</DialogTitle>
          <DialogDescription>
            {CLIENT_NAME[client]} · {monthLabel} · each client is planned on its own 30 days, so a person is listed once per
            client
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {tiles.map(({ value, label, icon: Icon, tone }) => (
            <button
              key={value}
              type="button"
              aria-pressed={statusFilter === value}
              onClick={() => setStatusFilter(value)}
              className={`rounded-xl border p-3 text-left transition-colors hover:bg-secondary/40 ${
                statusFilter === value ? "border-primary bg-secondary/40" : "border-border/40"
              }`}
            >
              <span className={`flex items-center gap-2 text-2xl font-semibold tabular-nums ${tone}`}>
                <Icon className="h-5 w-5" />
                {value === "ALL" ? forClient.length : loadingPlan ? "…" : count(value)}
              </span>
              <span className="text-xs text-muted-foreground">{label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={client} onValueChange={(v) => onClientChange(v as ClientFilter)}>
            <TabsList className="flex-wrap h-auto">
              {CLIENT_TABS.map((t) => (
                <TabsTrigger key={t.value} value={t.value}>
                  {t.label} ({t.value === "ALL" ? people.length : people.filter((p) => p.clash.clientCategory === t.value).length})
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              aria-label="Search staff, site or designation"
              placeholder="Search staff, site or designation..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            className="gap-1.5 sm:ml-auto"
            disabled={loadingPlan || forClient.length === 0}
            onClick={onDownloadReport}
          >
            <Download className="h-4 w-4" /> Report PDF
          </Button>
        </div>

        <div className="min-h-[320px] lg:min-h-0 flex-1 overflow-auto rounded-xl border border-border/40">
          <table className="w-full min-w-[1080px] text-sm">
            <thead className="sticky top-0 z-10 bg-secondary text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="p-3 text-left font-medium w-12">#</th>
                <th scope="col" className="p-3 text-left font-medium">Staff Name</th>
                <th scope="col" className="p-3 text-left font-medium">Client</th>
                <th scope="col" className="p-3 text-left font-medium">Designation</th>
                <th scope="col" className="p-3 text-left font-medium w-[38%]">Sites (days needed)</th>
                <th scope="col" className="p-3 text-right font-medium">Days Needed</th>
                <th scope="col" className="p-3 text-right font-medium">Days Planned</th>
                <th scope="col" className="p-3 text-left font-medium">Status</th>
                {onOpenSolution ? <th scope="col" className="p-3 text-right font-medium">Action</th> : null}
              </tr>
            </thead>
            <tbody>
              {visible.map((p, i) => (
                <tr
                  key={`${p.clash.clientCategory}-${p.clash.staffName}`}
                  className="border-t border-border/20 align-top hover:bg-secondary/20"
                >
                  <td className="p-3 text-muted-foreground tabular-nums">{i + 1}</td>
                  <td className="p-3">
                    <button
                      type="button"
                      className="font-medium text-left underline underline-offset-2 hover:text-primary"
                      title={`Open ${p.clash.staffName}'s ${CLIENT_NAME[p.clash.clientCategory]} profile and plan`}
                      onClick={() => onOpenStaff(p.clash)}
                    >
                      {p.clash.staffName}
                    </button>
                  </td>
                  <td className="p-3">
                    <Badge variant="outline" className="whitespace-nowrap">
                      {CLIENT_NAME[p.clash.clientCategory]}
                    </Badge>
                  </td>
                  <td className="p-3 text-xs">{p.designations.join(", ") || "—"}</td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1.5">
                      {p.sites.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className={`rounded-md border px-2 py-1 text-xs text-left hover:bg-secondary ${
                            s.verdict?.verdict.startsWith("Replace") ? "border-red-500/50" : "border-border/50"
                          }`}
                          title={`${s.designation || "—"}${s.verdict ? ` · ${s.verdict.verdict}` : ""} — click to open this project`}
                          onClick={() => onOpenProject(s.siteName)}
                        >
                          {s.siteName}
                          {p.designations.length > 1 ? <span className="text-muted-foreground"> · {s.designation}</span> : null}
                          {s.verdict ? <span className="ml-1 text-muted-foreground tabular-nums">{s.verdict.needed.toFixed(1)}d</span> : null}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="p-3 text-right tabular-nums">
                    {loadingPlan ? (
                      "…"
                    ) : (
                      <>
                        <span className="font-semibold">{p.needed.toFixed(1)}</span>
                        <span className="text-muted-foreground"> / 30</span>
                        <div className="mt-1.5 ml-auto h-1.5 w-24 rounded-full bg-secondary overflow-hidden">
                          <div
                            className={`h-full ${STATUS[p.status].bar}`}
                            style={{ width: `${Math.min(100, (p.needed / 30) * 100)}%` }}
                          />
                        </div>
                      </>
                    )}
                  </td>
                  <td className="p-3 text-right tabular-nums">{loadingPlan ? "…" : p.planned.toFixed(1)}</td>
                  <td className={`p-3 text-xs font-medium ${loadingPlan ? "text-muted-foreground" : STATUS[p.status].text}`}>
                    {loadingPlan ? "…" : STATUS[p.status].label}
                  </td>
                  {onOpenSolution ? (
                    <td className="p-3 text-right">
                      <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => onOpenSolution(p.clash)}>
                        <Sparkles className="h-3.5 w-3.5" /> Solution
                      </Button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
          {visible.length === 0 ? (
            <p className="p-10 text-center text-sm text-muted-foreground">
              {forClient.length === 0
                ? `No one is on multiple ${client === "ALL" ? "" : `${CLIENT_NAME[client]} `}sites.`
                : "No one matches this search or status."}
            </p>
          ) : null}
        </div>
        {loadingPlan ? (
          <p className="text-xs text-muted-foreground inline-flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading this month's days...
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
