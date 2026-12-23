import { useMemo, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronRight, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getHodWorkCategoryOptions,
  HOD_COMPANY_OPTIONS,
  HOD_SUB_TECHNICAL_UNIT_OPTIONS,
  HOD_TECHNICAL_UNIT_OPTIONS
} from "@/lib/hod-dashboard";

/**
 * A project number is [Company][Unit][Department 2][FY 2][Serial 2][Work type], e.g. GSAE1802R:
 * G = Geo Designs, S = Supervision, AE = Authority Engineer, FY 18 (2018-19), serial 02, R = Road.
 */
export function projectCodeParts(projectNumber?: string | null) {
  const match = (projectNumber ?? "").trim().toUpperCase().match(/^([A-Z])([A-Z])([A-Z]{2})(\d{2})\d{2}([A-Z])$/);
  if (!match) return { company: "", unit: "", department: "", year: "", workType: "" };
  const [, company, unit, department, year, workType] = match;
  return { company, unit, department, year, workType };
}

type FacetKey = "company" | "unit" | "department" | "year" | "workType";

const ALL_DEPARTMENTS = Object.values(HOD_SUB_TECHNICAL_UNIT_OPTIONS).flat();

const FACETS: Array<{ key: FacetKey; param: string; label: string; name: (code: string, department: string) => string }> = [
  { key: "company", param: "company", label: "Company", name: (c) => HOD_COMPANY_OPTIONS.find((o) => o.code === c)?.label ?? c },
  { key: "unit", param: "unit", label: "Unit", name: (c) => HOD_TECHNICAL_UNIT_OPTIONS.find((o) => o.code === c)?.label ?? c },
  {
    key: "department",
    param: "dept",
    label: "Department",
    name: (c) => {
      const label = ALL_DEPARTMENTS.find((o) => o.code === c)?.label;
      return label ? `${c} - ${label}` : c;
    }
  },
  { key: "year", param: "fy", label: "Year", name: (c) => `20${c}-${String(Number(c) + 1).padStart(2, "0").slice(-2)}` },
  {
    key: "workType",
    param: "work",
    label: "Work type",
    name: (c, department) => getHodWorkCategoryOptions(department).find((o) => o.code === c)?.label ?? c
  }
];

/**
 * Search and project-code filters, kept in the URL so they survive opening a project and coming back.
 * `getNumber` gives an item's project number; `getText` what the search box looks in.
 */
export function useProjectFilters<T>(items: T[], getNumber: (item: T) => string, getText: (item: T) => string) {
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get("q") ?? "";
  const selected = Object.fromEntries(FACETS.map((f) => [f.key, searchParams.get(f.param) ?? ""])) as Record<FacetKey, string>;

  const set = (param: string, value: string) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(param, value);
        else next.delete(param);
        return next;
      },
      { replace: true }
    );

  const clear = () =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        ["q", ...FACETS.map((f) => f.param)].forEach((p) => next.delete(p));
        return next;
      },
      { replace: true }
    );

  const { filtered, options } = useMemo(() => {
    const rows = items.map((item) => ({ item, parts: projectCodeParts(getNumber(item)), text: getText(item).toLowerCase() }));
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (row: (typeof rows)[number], skip?: FacetKey) =>
      words.every((w) => row.text.includes(w)) &&
      FACETS.every((f) => f.key === skip || !selected[f.key] || row.parts[f.key] === selected[f.key]);

    // Each filter lists only the codes found among projects that match the other filters, with how many there are.
    const options = Object.fromEntries(
      FACETS.map((f) => {
        const counts = new Map<string, { count: number; department: string }>();
        for (const row of rows) {
          const code = row.parts[f.key];
          if (!code || !matches(row, f.key)) continue;
          counts.set(code, { count: (counts.get(code)?.count ?? 0) + 1, department: row.parts.department });
        }
        const list = [...counts.entries()]
          .map(([code, { count, department }]) => ({ code, count, label: f.name(code, department) }))
          .sort((a, b) => (f.key === "year" ? b.code.localeCompare(a.code) : a.label.localeCompare(b.label)));
        return [f.key, list];
      })
    ) as Record<FacetKey, Array<{ code: string; count: number; label: string }>>;

    return { filtered: rows.filter((row) => matches(row)).map((row) => row.item), options };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, search, selected.company, selected.unit, selected.department, selected.year, selected.workType]);

  const active = Boolean(search) || FACETS.some((f) => selected[f.key]);
  return { search, selected, options, filtered, active, set, clear };
}

export type ProjectFilters = ReturnType<typeof useProjectFilters>;

const fieldClass = "px-3 py-2 rounded-xl bg-secondary/50 border border-border/50 text-sm";

/** The search box and a dropdown for each part of the project number. */
export function ProjectFilterBar({
  filters,
  total,
  placeholder = "Search project number or name..."
}: {
  filters: ProjectFilters;
  total: number;
  placeholder?: string;
}) {
  return (
    <div className="glass-panel p-4 mb-6 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[16rem]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="search"
            value={filters.search}
            onChange={(e) => filters.set("q", e.target.value)}
            placeholder={placeholder}
            aria-label="Search projects"
            className={`${fieldClass} w-full pl-9`}
          />
        </div>
        {FACETS.map((f) => (
          <select
            key={f.key}
            value={filters.selected[f.key]}
            onChange={(e) => filters.set(f.param, e.target.value)}
            aria-label={f.label}
            className={`${fieldClass} max-w-[16rem]`}
          >
            <option value="">All {f.label.toLowerCase()}s</option>
            {filters.options[f.key].map((o) => (
              <option key={o.code} value={o.code}>
                {o.label} ({o.count})
              </option>
            ))}
          </select>
        ))}
        {filters.active ? (
          <Button size="sm" variant="ghost" className="gap-1" onClick={filters.clear}>
            <X className="h-4 w-4" /> Clear
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        Showing {filters.filtered.length} of {total} projects. The filters read the project number, e.g. GSAE1802R = Geo
        Designs · Supervision · AE (Authority Engineer) · FY 2018-19 · serial 02 · Road.
      </p>
    </div>
  );
}

type BrowsableProject = { id: string; name: string; projectNumber: string; contractValue: number };

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value || 0);
}

/** All projects with filters; clicking one opens it. */
export function ProjectBrowser<P extends BrowsableProject>({
  projects,
  loading,
  onOpen,
  actions
}: {
  projects: P[];
  loading: boolean;
  onOpen: (projectId: string) => void;
  /** Buttons for all projects at once, shown above the list. */
  actions?: ReactNode;
}) {
  const filters = useProjectFilters(projects, (p) => p.projectNumber, (p) => `${p.projectNumber} ${p.name}`);

  return (
    <>
      <ProjectFilterBar filters={filters} total={projects.length} />
      <div className="glass-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-base font-semibold">Projects</h2>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
        {loading ? (
          <p className="text-sm text-muted-foreground p-6">Loading projects...</p>
        ) : filters.filtered.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">
            {projects.length === 0 ? "No eligible projects." : "No projects match these filters."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-sm min-w-[800px]">
              <thead>
                <tr className="bg-secondary/30 text-muted-foreground">
                  <th className="p-2.5 text-left font-medium">Project No.</th>
                  <th className="p-2.5 text-left font-medium">Project</th>
                  <th className="p-2.5 text-left font-medium">Department</th>
                  <th className="p-2.5 text-left font-medium">Year</th>
                  <th className="p-2.5 text-right font-medium">Contract Value</th>
                  <th className="p-2.5">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filters.filtered.map((project) => {
                  const parts = projectCodeParts(project.projectNumber);
                  return (
                    <tr
                      key={project.id}
                      className="border-t border-border/20 hover:bg-secondary/20 cursor-pointer"
                      onClick={() => onOpen(project.id)}
                    >
                      <td className="p-2.5 whitespace-nowrap font-medium">{project.projectNumber}</td>
                      <td className="p-2.5">{project.name}</td>
                      <td className="p-2.5 whitespace-nowrap">
                        {parts.department ? FACETS[2].name(parts.department, "") : "—"}
                      </td>
                      <td className="p-2.5 whitespace-nowrap">{parts.year ? FACETS[3].name(parts.year, "") : "—"}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(project.contractValue)}</td>
                      <td className="p-2.5 text-right">
                        <ChevronRight className="h-4 w-4 inline text-muted-foreground" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

/** Opening a project and going back to the list, keeping the filters in the URL. */
export function useOpenProject() {
  const [searchParams, setSearchParams] = useSearchParams();
  const projectId = searchParams.get("project") ?? "";
  const go = (id: string) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id) next.set("project", id);
      else next.delete("project");
      return next;
    });
  return { projectId, open: go, close: () => go("") };
}
