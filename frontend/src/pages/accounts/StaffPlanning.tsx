import { useMemo, useState } from "react";
import { useUrlTab } from "@/hooks/useUrlTab";
import { PageWrapper } from "@/components/PageWrapper";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { SubStaffAssignment, SubStaffClientCategory } from "@/lib/domain";
import {
  SubStaffFormFields,
  emptySubStaffForm,
  subStaffFormFromEntry,
  subStaffFormToPayload,
  applySubStaffDefaults,
  type SubStaffFormState
} from "@/components/substaff/SubStaffFormFields";
import { ReplaceStaffDialog } from "@/components/substaff/ReplaceStaffDialog";
import { SubStaffImportDialog } from "@/components/substaff/SubStaffImportDialog";
import { SubStaffPlanTable } from "@/components/substaff/SubStaffPlanTable";
import { StaffProfileDialog } from "@/components/substaff/StaffProfileDialog";
import { ProjectProfileDialog } from "@/components/substaff/ProjectProfileDialog";
import { ClashBoardDialog } from "@/components/substaff/ClashBoardDialog";
import { ClashSolutionDialog } from "@/components/substaff/ClashSolutionDialog";
import { ReassignmentSuggestionsDialog } from "@/components/substaff/ReassignmentSuggestionsDialog";
import { DataCleanupDialog } from "@/components/substaff/DataCleanupDialog";
import { ProjectPeriodsPanel } from "@/components/substaff/ProjectPeriodsPanel";
import { TpiRosterPanel } from "@/components/substaff/TpiRosterPanel";
import { SubStaffRegisterTable } from "@/components/substaff/SubStaffRegisterTable";
import { canReplaceStaff, isOpenSlotName } from "@/lib/sub-staff-ui";
import * as XLSX from "xlsx";

const CLIENT_NAME: Record<SubStaffClientCategory, string> = {
  MORTH: "MORTH",
  NHAI: "NHAI",
  NH_DIVISION: "NH Division",
  OTHER: "Other"
};
import { downloadSubStaffImportTemplate } from "@/lib/sub-staff-import";
import {
  downloadAllStaffPlanReport,
  downloadClashReport,
  downloadSiteMonthlyPlanReport,
  downloadStaffMonthlyPlanReport
} from "@/lib/sub-staff-pdf";
import { AlertTriangle, Download, FileUp, Loader2, Maximize2, Plus, RefreshCw, Sparkles, Trash2, Users } from "lucide-react";
import { toast } from "sonner";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const CLIENT_CATEGORY_OPTIONS: Array<{ value: SubStaffClientCategory | "ALL"; label: string }> = [
  { value: "ALL", label: "All Clients" },
  { value: "MORTH", label: "MORTH" },
  { value: "NHAI", label: "NHAI" },
  { value: "NH_DIVISION", label: "NH Division" },
  { value: "OTHER", label: "Other" }
];

export default function StaffPlanning() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<"ACTIVE" | "LEFT">("ACTIVE");
  const [categoryFilter, setCategoryFilter] = useState<SubStaffClientCategory | "ALL">("ALL");
  const [searchName, setSearchName] = useState("");
  const [searchDesignation, setSearchDesignation] = useState("");
  const [searchProject, setSearchProject] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [addForm, setAddForm] = useState<SubStaffFormState>(emptySubStaffForm);
  const [editingEntry, setEditingEntry] = useState<SubStaffAssignment | null>(null);
  const [replacing, setReplacing] = useState<SubStaffAssignment | null>(null);
  const [editForm, setEditForm] = useState<SubStaffFormState>(emptySubStaffForm);
  const [profileStaffName, setProfileStaffName] = useState<string | null>(null);
  const [profileProjectName, setProfileProjectName] = useState<string | null>(null);
  const [solutionStaffName, setSolutionStaffName] = useState<string | null>(null);
  const [solutionCategory, setSolutionCategory] = useState<SubStaffClientCategory | undefined>(undefined);
  const [mainTab, setMainTab] = useUrlTab<string>("data-entry");
  const [showClashBoard, setShowClashBoard] = useState(false);
  const [profileClient, setProfileClient] = useState<SubStaffClientCategory | undefined>(undefined);
  const [reassignmentAssignmentId, setReassignmentAssignmentId] = useState<string | null>(null);
  const [showDataCleanup, setShowDataCleanup] = useState(false);

  const now = new Date();
  const [planYear, setPlanYear] = useState(now.getFullYear());
  const [planMonth, setPlanMonth] = useState(now.getMonth() + 1);
  const [planSearchName, setPlanSearchName] = useState("");
  const [planSearchDesignation, setPlanSearchDesignation] = useState("");
  const [planSearchProject, setPlanSearchProject] = useState("");
  const [planCategoryFilter, setPlanCategoryFilter] = useState<SubStaffClientCategory | "ALL">("ALL");

  const { data: assignments = [], isLoading: loadingAssignments } = useQuery({
    queryKey: ["sub-staff-assignments", statusFilter, categoryFilter, searchName, searchDesignation, searchProject],
    queryFn: () =>
      api.getSubStaffAssignments({
        status: statusFilter,
        clientCategory: categoryFilter === "ALL" ? undefined : categoryFilter,
        staffName: searchName || undefined,
        designation: searchDesignation || undefined,
        siteName: searchProject || undefined
      })
  });

  const { data: options } = useQuery({
    queryKey: ["sub-staff-options"],
    queryFn: () => api.getSubStaffOptions()
  });

  const { data: projects = [] } = useQuery({
    queryKey: ["projects"],
    queryFn: () => api.getProjects(),
    staleTime: 60_000
  });
  const projectOptions = useMemo(
    () => projects.map((p) => ({ id: p.id, name: p.name, projectNumber: p.projectNumber ?? null })),
    [projects]
  );
  const projectNameOptions = useMemo(
    () => projectOptions.map((p) => p.name).filter(Boolean),
    [projectOptions]
  );

  const { data: clashReport } = useQuery({
    queryKey: ["sub-staff-clashes"],
    queryFn: () => api.getSubStaffClashes()
  });

  const { data: planRows = [], isLoading: loadingPlan } = useQuery({
    queryKey: ["sub-staff-plan", planYear, planMonth],
    queryFn: () => api.getSubStaffPlan(planYear, planMonth)
  });

  const refreshAssignments = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["sub-staff-assignments"] }),
      queryClient.invalidateQueries({ queryKey: ["sub-staff-clashes"] }),
      // Project counts beside names (roster tab + staff-name picker) depend on these records too.
      queryClient.invalidateQueries({ queryKey: ["tpi-roster"] }),
      queryClient.invalidateQueries({ queryKey: ["sub-staff-options"] })
    ]);

  const addMutation = useMutation({
    mutationFn: () => api.createSubStaffAssignment(subStaffFormToPayload(addForm)),
    onSuccess: async () => {
      toast.success("Staff record added");
      setShowAdd(false);
      setAddForm(emptySubStaffForm);
      await refreshAssignments();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed to add record")
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editingEntry) throw new Error("No record selected");
      return api.updateSubStaffAssignment(editingEntry.id, subStaffFormToPayload(editForm));
    },
    onSuccess: async () => {
      toast.success("Staff record saved");
      setEditingEntry(null);
      await refreshAssignments();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed to save record")
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteSubStaffAssignment(id),
    onSuccess: async () => {
      toast.success("Staff record deleted");
      setEditingEntry(null);
      await refreshAssignments();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed to delete")
  });

  const generatePlanMutation = useMutation({
    mutationFn: () => api.generateSubStaffPlan(planYear, planMonth),
    onSuccess: async () => {
      toast.success("Plan generated");
      await queryClient.invalidateQueries({ queryKey: ["sub-staff-plan", planYear, planMonth] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed to generate plan")
  });

  // Posting a month's confirmed days into Used MM (and Last Billed Month / Date) — once per row.
  const isVacantRow = (r: (typeof planRows)[number]) => r.assignment.status === "LEFT" || isOpenSlotName(r.assignment.staffName);
  const postableRows = planRows.filter(
    (r) => !isVacantRow(r) && !r.autoPlanned && !r.postedAt && r.plannedDaysConstruction + r.plannedDaysDlp > 0
  );
  const postableMm = postableRows.reduce((s, r) => s + (r.plannedDaysConstruction + r.plannedDaysDlp) / 30, 0);
  const postedRows = planRows.filter((r) => r.postedAt);
  const invalidateAfterPosting = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["sub-staff-plan"] }),
      queryClient.invalidateQueries({ queryKey: ["sub-staff-assignments"] }),
      queryClient.invalidateQueries({ queryKey: ["sub-staff-project-profile"] }),
      queryClient.invalidateQueries({ queryKey: ["sub-staff-profile"] }),
      queryClient.invalidateQueries({ queryKey: ["sub-staff-project-periods"] })
    ]);
  const postMonthMutation = useMutation({
    mutationFn: () => api.postSubStaffMonth(planYear, planMonth),
    onSuccess: async (r) => {
      toast.success(`Posted ${r.postedCount} row(s) — ${r.totalMm.toFixed(2)} MM added to Used MM`);
      await invalidateAfterPosting();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not post")
  });
  const unpostMonthMutation = useMutation({
    mutationFn: () => api.unpostSubStaffMonth(planYear, planMonth),
    onSuccess: async (r) => {
      toast.success(`Posting undone for ${r.unpostedCount} row(s)`);
      await invalidateAfterPosting();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not undo")
  });

  const setPlanDatesMutation = useMutation({
    mutationFn: ({ assignmentId, days }: { assignmentId: string; days: number[] | null }) =>
      api.setSubStaffPlanDates(assignmentId, planYear, planMonth, days),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sub-staff-plan", planYear, planMonth] }),
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not set the dates")
  });

  const setPlanDayMutation = useMutation({
    mutationFn: ({
      assignmentId,
      field,
      value
    }: {
      assignmentId: string;
      field: "construction" | "dlp";
      value: number;
    }) => api.setSubStaffPlanDay(assignmentId, planYear, planMonth, field, value),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sub-staff-plan", planYear, planMonth] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed to update day")
  });

  const confirmPlanDayMutation = useMutation({
    mutationFn: ({ assignmentId, confirmed }: { assignmentId: string; confirmed: boolean }) =>
      api.confirmSubStaffPlanDay(assignmentId, planYear, planMonth, confirmed),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sub-staff-plan", planYear, planMonth] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed to update")
  });

  // The plan holds every active record whatever the filters are, so a Left person who has already been
  // replaced is recognised even while only Left staff are listed.
  const activeAssignments = useMemo(() => planRows.map((r) => r.assignment), [planRows]);

  function openEdit(entry: SubStaffAssignment) {
    setEditingEntry(entry);
    setEditForm(subStaffFormFromEntry(entry));
  }

  // The clash banner follows the client tab you're on (Planning tab -> its client filter, otherwise the
  // Data Entry client filter). Each clash is already within one client type.
  const bannerCategory: SubStaffClientCategory | "ALL" = mainTab === "planning" ? planCategoryFilter : categoryFilter;
  const visibleClashes = (clashReport?.clashes ?? []).filter(
    (c) => bannerCategory === "ALL" || c.clientCategory === bannerCategory
  );

  type Clash = (typeof visibleClashes)[number];
  const openClashStaff = (clash: Clash) => {
    setProfileClient(clash.clientCategory);
    setProfileStaffName(clash.staffName);
  };
  const openClashSolution = (clash: Clash) => {
    setSolutionCategory(clash.clientCategory);
    setSolutionStaffName(clash.staffName);
  };
  const downloadVisibleClashReport = () =>
    downloadClashReport(
      planYear,
      planMonth,
      // In the all-clients view a person can appear once per client type — label them apart.
      visibleClashes.map((c) =>
        bannerCategory === "ALL" ? { ...c, staffName: `${c.staffName} (${CLIENT_NAME[c.clientCategory]})` } : c
      ),
      bannerCategory === "ALL" ? planRows : planRows.filter((r) => r.assignment.clientCategory === bannerCategory),
      bannerCategory === "ALL" ? "All clients" : CLIENT_NAME[bannerCategory]
    );

  /** Every designation without a person this month (TO BE NAME rows and Left people's open posts). */
  const downloadOpenPositionsExcel = (category: SubStaffClientCategory | "ALL") => {
    const rows = planRows.filter(
      (r) =>
        (r.assignment.status === "LEFT" || isOpenSlotName(r.assignment.staffName)) &&
        (category === "ALL" || r.assignment.clientCategory === category)
    );
    if (rows.length === 0) {
      toast.info("No open positions for this client / month");
      return;
    }
    const day = (v: string | null) => (v ? new Date(v).toISOString().slice(0, 10) : "");
    const data = rows
      .sort((a, b) => a.assignment.siteName.localeCompare(b.assignment.siteName) || a.assignment.designation.localeCompare(b.assignment.designation))
      .map((r) => {
        const a = r.assignment;
        const m = r.metrics;
        return {
          Client: CLIENT_NAME[a.clientCategory],
          Project: a.siteName,
          "Project No.": a.projectNumber ?? "",
          Designation: a.designation,
          Status: a.status === "LEFT" ? `${a.staffName} left` : "To be named",
          "Co-Ordinator": a.coOrdinator,
          Rate: a.rate,
          "Phase this month": m.currentPhase === "DLP" ? "DLP" : m.currentPhase === "COMPLETED" ? "Completed" : "Construction",
          "Constr. Period (Months)": a.constructionPeriodMonths,
          "DLP (Months)": a.dlpMonths,
          "Commencement Date": day(a.startDate),
          "Last Billed Date": day(a.lastBilledDate),
          "MM (Constr.)": a.mmConstruction,
          "MM (DLP)": a.mmDlp,
          "Total MM": a.totalMm,
          "Used MM": a.usedMm,
          "Balance MM": Math.round((a.totalMm - a.usedMm) * 100) / 100,
          "Balance MM (this phase)": m.currentPhase === "DLP" ? m.staffBalanceMmDlp : m.staffBalanceMmConstruction,
          "Months Left (this phase)": m.phaseRemainingMonths,
          "Days Needed / Month": Math.min(30, m.suggestedDaysPerMonth),
          [`Planned Days (${MONTH_NAMES[planMonth - 1]} ${planYear})`]: r.plannedDaysConstruction + r.plannedDaysDlp,
          "Potential Loss (MM)": Math.round((m.lossMmConstruction + m.lossMmDlp) * 100) / 100
        };
      });
    const sheet = XLSX.utils.json_to_sheet(data);
    sheet["!cols"] = Object.keys(data[0]).map((k) => ({ wch: Math.max(12, Math.min(40, k.length + 2)) }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Open Positions");
    const label = category === "ALL" ? "All" : CLIENT_NAME[category];
    XLSX.writeFile(book, `Open-Positions-${label}-${planYear}-${String(planMonth).padStart(2, "0")}.xlsx`);
  };

  const planByPerson = useMemo(() => {
    const nameQ = planSearchName.trim().toLowerCase();
    const designationQ = planSearchDesignation.trim().toLowerCase();
    const projectQ = planSearchProject.trim().toLowerCase();

    const groups = new Map<string, typeof planRows>();
    for (const row of planRows) {
      if (nameQ && !row.assignment.staffName.toLowerCase().includes(nameQ)) continue;
      if (designationQ && !row.assignment.designation.toLowerCase().includes(designationQ)) continue;
      if (projectQ && !row.assignment.siteName.toLowerCase().includes(projectQ)) continue;
      if (planCategoryFilter !== "ALL" && row.assignment.clientCategory !== planCategoryFilter) continue;
      // A vacant position (TO BE NAME, or someone Left whose designation is still needed) is not a
      // person — each gets its own card and its own month, like the server plans it.
      const vacant = row.assignment.status === "LEFT" || isOpenSlotName(row.assignment.staffName);
      // NHAI, MORTH, NH Division and Other each give the person their own 30-day month.
      const key = vacant
        ? `vacant:${row.assignment.id}`
        : `${row.assignment.clientCategory}|${row.assignment.staffName.trim().toLowerCase() || row.assignment.id}`;
      const list = groups.get(key) ?? [];
      list.push(row);
      groups.set(key, list);
    }
    const isVacantGroup = (g: typeof planRows) =>
      g[0].assignment.status === "LEFT" || isOpenSlotName(g[0].assignment.staffName);
    return [...groups.values()].sort((a, b) => {
      // Real people first, then open positions grouped by project.
      if (isVacantGroup(a) !== isVacantGroup(b)) return isVacantGroup(a) ? 1 : -1;
      return isVacantGroup(a)
        ? a[0].assignment.siteName.localeCompare(b[0].assignment.siteName)
        : a[0].assignment.staffName.localeCompare(b[0].assignment.staffName);
    });
  }, [planRows, planSearchName, planSearchDesignation, planSearchProject, planCategoryFilter]);

  const yearOptions = Array.from({ length: 6 }, (_, i) => now.getFullYear() - 1 + i);

  return (
    <PageWrapper>
      <div className="page-header">
        <h1 className="page-title inline-flex items-center gap-2">
          <Users className="h-6 w-6" /> Sub-Professional Staff Planning
        </h1>
        <p className="page-subtitle">
          Intermediate staff deployment across sites — data entry, duplicate/clash detection, and monthly
          attendance planning.
        </p>
      </div>

      {visibleClashes.length > 0 ? (
        <div className="glass-panel p-4 mb-4 border border-amber-500/40 bg-amber-500/5">
          <p className="text-sm font-semibold text-amber-700 dark:text-amber-400 inline-flex items-center gap-2 flex-wrap">
            <button
              type="button"
              className="inline-flex items-center gap-2 text-left underline-offset-4 hover:underline"
              title="Open the full-screen table"
              onClick={() => setShowClashBoard(true)}
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {visibleClashes.length} staff member(s) on multiple designations/sites
                {bannerCategory === "ALL" ? " (NHAI, MORTH, NH Division and Other counted separately)" : ` — ${CLIENT_NAME[bannerCategory]} sites only`}
              </span>
              <Maximize2 className="h-3.5 w-3.5 shrink-0" />
            </button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="ml-2 h-7 gap-1 text-xs border-amber-500/40"
              disabled={loadingPlan}
              title={`Stay / replace suggestion per person and site for ${MONTH_NAMES[planMonth - 1]} ${planYear} (the month selected on the Planning tab)`}
              onClick={downloadVisibleClashReport}
            >
              <Download className="h-3.5 w-3.5" /> Report PDF ({MONTH_NAMES[planMonth - 1].slice(0, 3)} {planYear})
            </Button>
          </p>
          <div className="mt-2 space-y-1.5 max-h-40 overflow-auto">
            {visibleClashes.map((clash) => (
              <p
                key={`${clash.clientCategory}-${clash.staffName}`}
                className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1.5"
              >
                <button
                  type="button"
                  className="font-medium text-foreground underline underline-offset-2 hover:text-primary"
                  onClick={() => openClashStaff(clash)}
                >
                  {clash.staffName}
                </button>
                <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                  {CLIENT_NAME[clash.clientCategory]}
                </Badge>
                — {clash.assignments.map((a) => `${a.designation} @ ${a.siteName}`).join(" · ")}
                <button
                  type="button"
                  className="ml-1.5 inline-flex items-center gap-1 rounded-full border border-amber-500/40 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400 hover:bg-amber-500/10"
                  onClick={() => openClashSolution(clash)}
                >
                  <Sparkles className="h-3 w-3" />
                  Solution
                </button>
              </p>
            ))}
          </div>
        </div>
      ) : null}

      <Tabs value={mainTab} onValueChange={setMainTab}>
        <TabsList className="grid w-full max-w-2xl grid-cols-4">
          <TabsTrigger value="data-entry">Data Entry</TabsTrigger>
          <TabsTrigger value="planning">Planning</TabsTrigger>
          <TabsTrigger value="project-periods">Project Periods</TabsTrigger>
          <TabsTrigger value="roster">TPI Staff Roster</TabsTrigger>
        </TabsList>

        <TabsContent value="data-entry" className="space-y-4 pt-4">
          <Tabs value={categoryFilter} onValueChange={(v) => setCategoryFilter(v as SubStaffClientCategory | "ALL")}>
            <TabsList className="flex w-full flex-wrap h-auto">
              {CLIENT_CATEGORY_OPTIONS.map((opt) => (
                <TabsTrigger key={opt.value} value={opt.value} className="flex-1">
                  {opt.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="glass-panel p-4 flex flex-wrap items-center gap-3">
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as "ACTIVE" | "LEFT")}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="LEFT">Left</SelectItem>
              </SelectContent>
            </Select>
            <SearchableSelect
              className="w-[200px]"
              value={searchName}
              onChange={setSearchName}
              options={options?.staffNames ?? []}
              placeholder="Staff name"
              searchPlaceholder="Search staff name..."
              allLabel="All staff"
            />
            <SearchableSelect
              className="w-[180px]"
              value={searchDesignation}
              onChange={setSearchDesignation}
              options={options?.designations ?? []}
              placeholder="Designation"
              searchPlaceholder="Search designation..."
              allLabel="All designations"
            />
            <SearchableSelect
              className="w-[200px]"
              value={searchProject}
              onChange={setSearchProject}
              options={projectNameOptions}
              placeholder="Project"
              searchPlaceholder="Search project..."
              allLabel="All projects"
            />
            <div className="ml-auto flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={loadingPlan}
                title={`Every designation without a person (TO BE NAME and Left staff's open posts) for ${MONTH_NAMES[planMonth - 1]} ${planYear}, for the client selected above`}
                onClick={() => downloadOpenPositionsExcel(categoryFilter)}
              >
                <Download className="h-4 w-4" />
                Open Positions Excel
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => downloadSubStaffImportTemplate()}>
                <Download className="h-4 w-4" />
                Sample Excel
              </Button>
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setShowImport(true)}>
                <FileUp className="h-4 w-4" />
                Import Excel
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setShowDataCleanup(true)}>
                Fix Duplicates
              </Button>
              <Button
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  setAddForm(emptySubStaffForm);
                  setShowAdd(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Add Staff
              </Button>
            </div>
          </div>

          <div className="glass-panel p-3">
            {loadingAssignments ? (
              <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-6">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading records...
              </p>
            ) : assignments.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">
                No records yet. Click "Add Staff" or "Import Excel" to begin.
              </p>
            ) : (
              <SubStaffRegisterTable
                entries={assignments}
                projectFilter={searchProject}
                onOpenEdit={openEdit}
                onReplace={setReplacing}
                canReplace={(entry) => entry.status === "ACTIVE" || (!loadingPlan && canReplaceStaff(entry, activeAssignments))}
                onOpenStaff={(name) => {
              setProfileClient(undefined);
              setProfileStaffName(name);
            }}
                onOpenProject={setProfileProjectName}
              />
            )}
          </div>
        </TabsContent>

        <TabsContent value="planning" className="space-y-4 pt-4">
          <Tabs
            value={planCategoryFilter}
            onValueChange={(v) => setPlanCategoryFilter(v as SubStaffClientCategory | "ALL")}
          >
            <TabsList className="flex w-full flex-wrap h-auto">
              {CLIENT_CATEGORY_OPTIONS.map((opt) => (
                <TabsTrigger key={opt.value} value={opt.value} className="flex-1">
                  {opt.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="glass-panel p-4 flex flex-wrap items-center gap-3">
            <Select value={String(planMonth)} onValueChange={(v) => setPlanMonth(Number(v))}>
              <SelectTrigger className="w-40">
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
            <Select value={String(planYear)} onValueChange={(v) => setPlanYear(Number(v))}>
              <SelectTrigger className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {yearOptions.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={generatePlanMutation.isPending}
              onClick={() => generatePlanMutation.mutate()}
            >
              <RefreshCw className="h-4 w-4" />
              {generatePlanMutation.isPending ? "Generating..." : "Generate / Refresh Plan"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={planByPerson.length === 0}
              title="All staff shown below (current filters apply) on one table, with their dates and days"
              onClick={() =>
                downloadAllStaffPlanReport(planYear, planMonth, planByPerson)
              }
            >
              <Download className="h-4 w-4" />
              Staff Plans PDF ({planByPerson.length})
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              title="Every designation without a person this month (TO BE NAME and Left staff's open posts), with sites and MM"
              onClick={() => downloadOpenPositionsExcel(planCategoryFilter)}
            >
              <Download className="h-4 w-4" />
              Open Positions Excel
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5"
              disabled={postableRows.length === 0 || postMonthMutation.isPending}
              title="Adds each confirmed (or hand-edited) row's days / 30 to that person's Used MM and sets their Last Billed Month / Date to this month. Each row is posted only once."
              onClick={() => {
                const label = `${MONTH_NAMES[planMonth - 1]} ${planYear}`;
                if (
                  window.confirm(
                    `Post ${label}: add ${postableMm.toFixed(2)} MM to Used MM across ${postableRows.length} confirmed row(s), ` +
                      `and set their Last Billed Month / Date to ${label}?\n\nUnconfirmed rows are not posted. This can be undone.`
                  )
                ) {
                  postMonthMutation.mutate();
                }
              }}
            >
              Post {MONTH_NAMES[planMonth - 1].slice(0, 3)} to Used MM
              {postableRows.length ? ` (${postableRows.length})` : ""}
            </Button>
            {postedRows.length ? (
              <Button
                size="sm"
                variant="ghost"
                className="gap-1.5 text-muted-foreground"
                disabled={unpostMonthMutation.isPending}
                onClick={() => {
                  if (window.confirm(`Undo the ${MONTH_NAMES[planMonth - 1]} ${planYear} posting for ${postedRows.length} row(s)? Their Used MM and Last Billed dates go back.`)) {
                    unpostMonthMutation.mutate();
                  }
                }}
              >
                Undo posting ({postedRows.length})
              </Button>
            ) : null}
          </div>
          <div className="glass-panel p-4 flex flex-wrap items-center gap-3">
            <SearchableSelect
              className="w-[200px]"
              value={planSearchName}
              onChange={setPlanSearchName}
              options={options?.staffNames ?? []}
              placeholder="Staff name"
              searchPlaceholder="Search staff name..."
              allLabel="All staff"
            />
            <SearchableSelect
              className="w-[180px]"
              value={planSearchDesignation}
              onChange={setPlanSearchDesignation}
              options={options?.designations ?? []}
              placeholder="Designation"
              searchPlaceholder="Search designation..."
              allLabel="All designations"
            />
            <SearchableSelect
              className="w-[200px]"
              value={planSearchProject}
              onChange={setPlanSearchProject}
              options={projectNameOptions}
              placeholder="Project"
              searchPlaceholder="Search project..."
              allLabel="All projects"
            />
            <p className="text-xs text-muted-foreground">
              Each site is planned for only the phase it's in this month (Construction or DLP, from Start Date to
              Last Billed Date), then each person's 30 days are split across their sites — soonest-ending first,
              then higher rate. Click "How was this split?" on any row for the working. Confirmed rows are never
              overwritten by a refresh.
            </p>
          </div>

          <div className="glass-panel p-5">
            {loadingPlan ? (
              <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-6">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading plan...
              </p>
            ) : planByPerson.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">
                No active staff records yet, or no plan generated for this month.
              </p>
            ) : (
              <div className="space-y-4">
                {planByPerson.map((rows) => {
                  const staffName = rows[0].assignment.staffName;
                  const first = rows[0].assignment;
                  const vacant = first.status === "LEFT" || isOpenSlotName(staffName);
                  const totalDays = rows.reduce((s, r) => s + r.plannedDaysConstruction + r.plannedDaysDlp, 0);
                  return (
                    <div
                      key={vacant ? first.id : `${first.clientCategory}-${staffName}`}
                      className={`rounded-xl border overflow-hidden ${vacant ? "border-amber-500/40" : "border-border/40"}`}
                    >
                      <div className="px-4 py-2.5 bg-secondary/20 flex items-center justify-between gap-3">
                        {vacant ? (
                          <span className="text-sm">
                            <span className="font-medium">Open position — {first.designation || "—"}</span>
                            <span className="text-muted-foreground">
                              {" "}
                              @ {first.siteName}
                              {first.status === "LEFT" ? ` · ${staffName} left, MM still to be used` : " · to be deployed"}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              className="font-medium text-sm underline underline-offset-2 hover:text-primary"
                              onClick={() => {
                                setProfileClient(first.clientCategory);
                                setProfileStaffName(staffName);
                              }}
                            >
                              {staffName}
                            </button>
                            <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                              {CLIENT_NAME[first.clientCategory]} sites
                            </Badge>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-2">
                          <Badge variant={totalDays > 30 ? "destructive" : "secondary"}>
                            {totalDays.toFixed(1)} / 30 days this month
                          </Badge>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 gap-1 text-xs"
                            title={`Download ${staffName}'s attendance plan for ${MONTH_NAMES[planMonth - 1]} ${planYear}`}
                            onClick={() =>
                              downloadStaffMonthlyPlanReport(
                                planYear,
                                planMonth,
                                // all of this person's sites, even ones hidden by the project/designation filters
                                // (an open position is just its own row)
                                [
                                  vacant
                                    ? rows
                                    : planRows.filter(
                                        (r) =>
                                          !isOpenSlotName(r.assignment.staffName) &&
                                          r.assignment.status !== "LEFT" &&
                                          r.assignment.clientCategory === first.clientCategory &&
                                          r.assignment.staffName.trim().toLowerCase() === staffName.trim().toLowerCase()
                                      )
                                ]
                              )
                            }
                          >
                            <Download className="h-3.5 w-3.5" /> PDF
                          </Button>
                        </span>
                      </div>
                      <SubStaffPlanTable
                  planYear={planYear}
                  planMonth={planMonth}
                  onEditPlanDates={(assignmentId, days) => setPlanDatesMutation.mutate({ assignmentId, days })}
                        rows={rows}
                        firstColumnLabel="Site"
                        renderFirstColumn={(row) =>
                          row.assignment.siteName ? (
                            <span className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                className="underline underline-offset-2 hover:text-primary"
                                onClick={() => setProfileProjectName(row.assignment.siteName)}
                              >
                                {row.assignment.siteName}
                              </button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-6 px-1.5 gap-1 text-[11px]"
                                title={`Download ${row.assignment.siteName} attendance plan for ${MONTH_NAMES[planMonth - 1]} ${planYear}`}
                                onClick={() => {
                                  const siteRows = planByPerson.flat().filter((planRow) =>
                                    planRow.assignment.siteName.localeCompare(row.assignment.siteName, undefined, { sensitivity: "base" }) === 0
                                  );
                                  downloadSiteMonthlyPlanReport(row.assignment.siteName, planYear, planMonth, siteRows);
                                }}
                              >
                                <Download className="h-3 w-3" /> PDF
                              </Button>
                            </span>
                          ) : (
                            "—"
                          )
                        }
                        onEditPlanDay={(assignmentId, field, value) =>
                          setPlanDayMutation.mutate({ assignmentId, field, value })
                        }
                        onConfirmPlanDay={(assignmentId, confirmed) =>
                          confirmPlanDayMutation.mutate({ assignmentId, confirmed })
                        }
                        onFindOpenPositions={(assignmentId) => setReassignmentAssignmentId(assignmentId)}
                        budgetScope="person"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="project-periods" className="pt-4">
          <ProjectPeriodsPanel onOpenProject={setProfileProjectName} />
        </TabsContent>

        <TabsContent value="roster" className="pt-4">
          <TpiRosterPanel
            onOpenStaff={(name) => {
              setProfileClient(undefined);
              setProfileStaffName(name);
            }}
            onAddToProject={(name, designation, siteName) => {
              const project = projectOptions.find(
                (p) => p.name.trim().toLowerCase() === siteName.trim().toLowerCase()
              );
              setAddForm({
                ...emptySubStaffForm,
                staffName: name,
                designation,
                siteName: project?.name ?? siteName,
                projectId: project?.id ?? "",
                projectNumber: project?.projectNumber ?? "",
                clientCategory: /morth/i.test(siteName) ? "MORTH" : /nhai/i.test(siteName) ? "NHAI" : "OTHER"
              });
              setShowAdd(true);
            }}
          />
        </TabsContent>
      </Tabs>

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Staff Record</DialogTitle>
            <DialogDescription>One row per staff member per designation per site.</DialogDescription>
          </DialogHeader>
          <SubStaffFormFields
            value={addForm}
            onChange={(patch) => {
              const changedKey = Object.keys(patch)[0] as keyof SubStaffFormState;
              setAddForm((prev) => applySubStaffDefaults({ ...prev, ...patch }, changedKey));
            }}
            designationOptions={options?.designations ?? []}
            staffNameOptions={options?.staffNames ?? []}
            projectOptions={projectOptions}
            staffHints={options?.staffHints}
          />
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setShowAdd(false)}>
              Cancel
            </Button>
            <Button disabled={!addForm.staffName.trim() || addMutation.isPending} onClick={() => addMutation.mutate()}>
              {addMutation.isPending ? "Saving..." : "Save Record"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editingEntry)} onOpenChange={(open) => !open && setEditingEntry(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Staff Record</DialogTitle>
            <DialogDescription>
              {editingEntry ? `${editingEntry.staffName} — ${editingEntry.designation || "no designation"}` : ""}
            </DialogDescription>
          </DialogHeader>
          <SubStaffFormFields
            value={editForm}
            onChange={(patch) => {
              const changedKey = Object.keys(patch)[0] as keyof SubStaffFormState;
              setEditForm((prev) => applySubStaffDefaults({ ...prev, ...patch }, changedKey));
            }}
            designationOptions={options?.designations ?? []}
            staffNameOptions={options?.staffNames ?? []}
            projectOptions={projectOptions}
            staffHints={options?.staffHints}
          />
          <DialogFooter className="gap-2 sm:justify-between">
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive gap-1.5"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (editingEntry && window.confirm("Delete this staff record?")) deleteMutation.mutate(editingEntry.id);
              }}
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </Button>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setEditingEntry(null)}>
                Cancel
              </Button>
              <Button disabled={updateMutation.isPending} onClick={() => updateMutation.mutate()}>
                {updateMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReplaceStaffDialog
        assignment={replacing}
        onClose={() => setReplacing(null)}
        designationOptions={options?.designations ?? []}
        staffNameOptions={options?.staffNames ?? []}
        projectOptions={projectOptions}
      />
      <SubStaffImportDialog
        open={showImport}
        onOpenChange={setShowImport}
        designationOptions={options?.designations ?? []}
        staffNameOptions={options?.staffNames ?? []}
        projectOptions={projectOptions}
      />
      {/* Before the profile / project / solution popups, which open on top of it. */}
      <ClashBoardDialog
        open={showClashBoard}
        onClose={() => setShowClashBoard(false)}
        clashes={clashReport?.clashes ?? []}
        planRows={planRows}
        loadingPlan={loadingPlan}
        monthLabel={`${MONTH_NAMES[planMonth - 1]} ${planYear}`}
        client={bannerCategory}
        onClientChange={mainTab === "planning" ? setPlanCategoryFilter : setCategoryFilter}
        onOpenStaff={openClashStaff}
        onOpenProject={setProfileProjectName}
        onOpenSolution={openClashSolution}
        onDownloadReport={downloadVisibleClashReport}
      />
      <StaffProfileDialog
        staffName={profileStaffName}
        onClose={() => setProfileStaffName(null)}
        // Opened from a client tab / clash / card: only that client's sites. From "All Clients": everything.
        clientCategory={profileClient ?? (bannerCategory === "ALL" ? undefined : bannerCategory)}
        designationFilter={searchDesignation}
        projectFilter={searchProject}
      />
      <ProjectProfileDialog
        projectName={profileProjectName}
        onClose={() => setProfileProjectName(null)}
        designationFilter={searchDesignation}
        staffNameFilter={searchName}
        designationOptions={options?.designations ?? []}
        staffNameOptions={options?.staffNames ?? []}
        projectOptions={projectOptions}
      />
      <ClashSolutionDialog
        staffName={solutionStaffName}
        clientCategory={solutionCategory}
        onClose={() => setSolutionStaffName(null)}
        initialYear={planYear}
        initialMonth={planMonth}
      />
      <ReassignmentSuggestionsDialog
        assignmentId={reassignmentAssignmentId}
        onClose={() => setReassignmentAssignmentId(null)}
      />
      <DataCleanupDialog
        open={showDataCleanup}
        onClose={() => setShowDataCleanup(false)}
        projectOptions={projectOptions}
        designationOptions={options?.designations ?? []}
      />
    </PageWrapper>
  );
}
