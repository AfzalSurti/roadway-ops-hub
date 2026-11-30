import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import type { SubStaffPhase, SubStaffProjectPeriod } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PhaseBadge } from "@/components/substaff/SubStaffPlanTable";
import { ProjectPeriodDialog } from "@/components/substaff/ProjectPeriodDialog";

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

const PHASE_FILTERS: Array<{ value: SubStaffPhase | "ALL"; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "CONSTRUCTION", label: "Construction" },
  { value: "DLP", label: "DLP" },
  { value: "COMPLETED", label: "Completed" }
];

/**
 * Every project with its contract period and the phase it's in today (from Start Date -> Last Billed
 * Date). Completed projects are marked so; editing a project here corrects the period — e.g. adding a
 * granted EOT — for every staff record on it in one go.
 */
export function ProjectPeriodsPanel({ onOpenProject }: { onOpenProject: (siteName: string) => void }) {
  const [phaseFilter, setPhaseFilter] = useState<SubStaffPhase | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<SubStaffProjectPeriod | null>(null);

  const { data: periods = [], isLoading } = useQuery({
    queryKey: ["sub-staff-project-periods"],
    queryFn: () => api.getSubStaffProjectPeriods()
  });

  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: periods.length, CONSTRUCTION: 0, DLP: 0, COMPLETED: 0 };
    for (const p of periods) c[p.currentPhase] += 1;
    return c;
  }, [periods]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periods.filter(
      (p) => (phaseFilter === "ALL" || p.currentPhase === phaseFilter) && (!q || p.siteName.toLowerCase().includes(q))
    );
  }, [periods, phaseFilter, search]);

  return (
    <div className="space-y-4">
      <div className="glass-panel p-4 flex flex-wrap items-center gap-3">
        <Tabs value={phaseFilter} onValueChange={(v) => setPhaseFilter(v as SubStaffPhase | "ALL")}>
          <TabsList>
            {PHASE_FILTERS.map((f) => (
              <TabsTrigger key={f.value} value={f.value}>
                {f.label} ({counts[f.value] ?? 0})
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Input
          className="w-[240px]"
          placeholder="Search project..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Phase = months from Start Date to Last Billed Date vs. the Construction period. Edit a project to add an
          EOT or correct its period for all its staff at once.
        </p>
      </div>

      <div className="glass-panel p-5">
        {isLoading ? (
          <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-6">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading projects...
          </p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">No projects match.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-xs min-w-[1200px]">
              <thead>
                <tr className="bg-secondary/30 text-muted-foreground">
                  <th className="p-2 text-left font-medium">Project</th>
                  <th className="p-2 text-right font-medium">Staff</th>
                  <th className="p-2 text-left font-medium">Start Date</th>
                  <th className="p-2 text-left font-medium">Last Billed Date</th>
                  <th className="p-2 text-right font-medium">Billed Months</th>
                  <th className="p-2 text-right font-medium">Constr. Months</th>
                  <th className="p-2 text-right font-medium">DLP Months</th>
                  <th className="p-2 text-right font-medium">EOT Months</th>
                  <th className="p-2 text-left font-medium">Phase Now</th>
                  <th className="p-2 text-right font-medium">Remaining Constr.</th>
                  <th className="p-2 text-right font-medium">Remaining DLP</th>
                  <th className="p-2 text-left font-medium">&nbsp;</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => {
                  const anyMixed = Object.values(p.mixed).some(Boolean);
                  return (
                    <tr key={p.siteName} className="border-t border-border/20">
                      <td className="p-2">
                        <button
                          type="button"
                          className="font-medium underline underline-offset-2 hover:text-primary text-left"
                          onClick={() => onOpenProject(p.siteName)}
                        >
                          {p.siteName}
                        </button>
                        {anyMixed ? (
                          <div className="text-[11px] text-amber-700 dark:text-amber-400">
                            Staff records on this project have differing period values
                          </div>
                        ) : null}
                      </td>
                      <td className="p-2 text-right tabular-nums">
                        {p.activeStaffCount}/{p.staffCount}
                      </td>
                      <td className="p-2 whitespace-nowrap">{formatDate(p.startDate)}</td>
                      <td className="p-2 whitespace-nowrap">{formatDate(p.lastBilledDate)}</td>
                      <td className="p-2 text-right tabular-nums">{p.billedMonthsTotal.toFixed(2)}</td>
                      <td className="p-2 text-right tabular-nums">{p.constructionPeriodMonths}</td>
                      <td className="p-2 text-right tabular-nums">{p.dlpMonths}</td>
                      <td className="p-2 text-right tabular-nums whitespace-nowrap">
                        {p.eotMonths ? `${p.eotMonths} (${p.eotAppliesTo === "CONSTRUCTION" ? "Constr." : "DLP"})` : "—"}
                      </td>
                      <td className="p-2">
                        <PhaseBadge phase={p.currentPhase} />
                      </td>
                      <td className="p-2 text-right tabular-nums">{p.remainingConsMonths.toFixed(2)}</td>
                      <td className="p-2 text-right tabular-nums">{p.remainingDlpMonths.toFixed(2)}</td>
                      <td className="p-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={p.currentPhase === "COMPLETED" ? "default" : "outline"}
                          className="gap-1 h-7 text-xs"
                          onClick={() => setEditing(p)}
                        >
                          <CalendarClock className="h-3.5 w-3.5" />
                          {p.currentPhase === "COMPLETED" ? "Add EOT / Correct" : "Edit Period"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ProjectPeriodDialog period={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
