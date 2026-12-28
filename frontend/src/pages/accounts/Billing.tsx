import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PageWrapper } from "@/components/PageWrapper";
import { ProjectEditDialog } from "@/components/accounts/ProjectEditDialog";
import { ProjectBrowser, projectCodeParts, useOpenProject } from "@/components/ProjectBrowser";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import type { ProjectBillingEntry } from "@/lib/domain";
import {
  applyAutoCalc,
  BillFormFields,
  billFormFromEntry,
  billFormToPayload,
  emptyBillForm,
  type BillFormState
} from "@/components/billing/BillFormFields";
import { BillImportDialog } from "@/components/billing/BillImportDialog";
import { BillWorkbookImportDialog } from "@/components/billing/BillWorkbookImportDialog";
import { useDragScroll } from "@/hooks/useDragScroll";
import { downloadBillingImportTemplate } from "@/lib/billing-import";
import { ArrowLeft, Download, FileSpreadsheet, FileText, FileUp, Landmark, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value || 0);
}

type AmountKey =
  | "basicAmountClaimed"
  | "basicAmountPassed"
  | "gstAmount"
  | "totalAmount"
  | "creditAmount"
  | "creditGst"
  | "creditTotal"
  | "tds"
  | "cess"
  | "sdRetention"
  | "gstDeduction"
  | "amountToReceive"
  | "chequeAmount"
  | "amountHold"
  | "gstReceived";

/** The amount columns before Status, in table order; each one is also added up in the TOTAL row. */
const AMOUNT_COLUMNS: Array<{ key: AmountKey; label: string }> = [
  { key: "basicAmountClaimed", label: "Basic Amt Claimed" },
  { key: "basicAmountPassed", label: "Basic Amt Passed" },
  { key: "gstAmount", label: "18% GST" },
  { key: "totalAmount", label: "Total Amount" },
  { key: "tds", label: "TDS" },
  { key: "cess", label: "1% Cess" },
  { key: "sdRetention", label: "SD / Retention" },
  { key: "gstDeduction", label: "GST (Ded.)" },
  { key: "amountToReceive", label: "Amt to Receive" },
  { key: "chequeAmount", label: "Chq. Amt" },
  { key: "amountHold", label: "Amt Hold" },
  { key: "gstReceived", label: "GST Received" }
];

/** The credit note columns, last in the table, after the delete button. */
const CREDIT_COLUMNS: Array<{ key: AmountKey; label: string }> = [
  { key: "creditAmount", label: "Credit Amt" },
  { key: "creditGst", label: "GST on Credit" },
  { key: "creditTotal", label: "Credit Total" }
];

/** 1% cess is only for PMC and TPI projects. */
const CESS_DEPARTMENTS = ["PM", "TP"];

/** Header and TOTAL cells stay in view while the table scrolls, so they need a solid background. */
const stickyHead = "sticky top-0 z-10 bg-muted";
const stickyFoot = "sticky bottom-0 z-10 bg-muted";

function formatDate(value: string | null) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export default function AccountsBillingLedger() {
  const queryClient = useQueryClient();
  const { projectId: activeProjectId, open: openProject, close: closeProject } = useOpenProject();
  const [showAddBill, setShowAddBill] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [showWorkbookImport, setShowWorkbookImport] = useState(false);
  const [addForm, setAddForm] = useState<BillFormState>(emptyBillForm);
  const [editingProject, setEditingProject] = useState(false);
  const [editingBill, setEditingBill] = useState<ProjectBillingEntry | null>(null);
  const [editForm, setEditForm] = useState<BillFormState>(emptyBillForm);
  const { ref: tableBox, ...dragScroll } = useDragScroll<HTMLDivElement>();

  const { data: eligibleProjects = [], isLoading: loadingProjects } = useQuery({
    queryKey: ["billing-projects"],
    queryFn: () => api.getFinancialProjects(),
    staleTime: 5 * 60 * 1000
  });

  const { data: projectDetail } = useQuery({
    queryKey: ["billing-project-detail", activeProjectId],
    queryFn: () => api.getProjectFinancial(activeProjectId),
    enabled: Boolean(activeProjectId)
  });

  const { data: entries = [], isLoading: loadingEntries } = useQuery({
    queryKey: ["billing-entries", activeProjectId],
    queryFn: () => api.getProjectBillingEntries(activeProjectId),
    enabled: Boolean(activeProjectId)
  });

  // Only for the TDS % a new bill starts with.
  const { data: contract = null } = useQuery({
    queryKey: ["billing-contract", activeProjectId],
    queryFn: () => api.getBillingContract(activeProjectId),
    enabled: Boolean(activeProjectId)
  });

  const { data: accountsProjects = [] } = useQuery({
    queryKey: ["accounts-projects"],
    queryFn: () => api.getAccountsProjects(),
    enabled: Boolean(activeProjectId)
  });
  const activeProject = accountsProjects.find((p) => p.id === activeProjectId);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["billing-entries", activeProjectId] });

  const addMutation = useMutation({
    mutationFn: () => api.createProjectBillingEntry(activeProjectId, billFormToPayload(addForm)),
    onSuccess: async () => {
      toast.success("Bill added");
      setShowAddBill(false);
      setAddForm(emptyBillForm);
      await refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed to add bill")
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editingBill) throw new Error("No bill selected");
      return api.updateProjectBillingEntry(editingBill.id, billFormToPayload(editForm));
    },
    onSuccess: async () => {
      toast.success("Bill saved");
      setEditingBill(null);
      await refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed to save bill")
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteProjectBillingEntry(id),
    onSuccess: async () => {
      toast.success("Bill deleted");
      setEditingBill(null);
      await refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed to delete")
  });

  const totals = useMemo(
    () =>
      Object.fromEntries(
        [...AMOUNT_COLUMNS, ...CREDIT_COLUMNS].map(({ key }) => [key, Math.round(entries.reduce((s, e) => s + (e[key] || 0), 0) * 100) / 100])
      ) as Record<AmountKey, number>,
    [entries]
  );

  // Another project keeps the column if one of its bills already has cess, so no deduction is hidden.
  const showCess =
    CESS_DEPARTMENTS.includes(projectCodeParts(projectDetail?.project.projectNumber).department) || entries.some((e) => e.cess > 0);
  const amountColumns = AMOUNT_COLUMNS.filter(({ key }) => key !== "cess" || showCess);

  function openEdit(entry: ProjectBillingEntry) {
    setEditingBill(entry);
    setEditForm(billFormFromEntry(entry, contract?.tdsPercent));
  }

  function openAdd() {
    setAddForm({ ...emptyBillForm, tdsPercent: contract?.tdsPercent ? String(contract.tdsPercent) : "" });
    setShowAddBill(true);
  }

  function confirmDelete(entry: ProjectBillingEntry) {
    if (window.confirm(`Delete ${entry.raBillNo || entry.billNo || "this bill"}? This can't be undone.`)) {
      deleteMutation.mutate(entry.id);
    }
  }

  return (
    <PageWrapper>
      <div className="page-header">
        <h1 className="page-title inline-flex items-center gap-2">
          <Landmark className="h-6 w-6" /> Billing
        </h1>
        <p className="page-subtitle">Per-project bill ledger — claim, amount passed, GST, TDS and payment received.</p>
      </div>

      {!activeProjectId ? (
        <ProjectBrowser
          projects={eligibleProjects}
          loading={loadingProjects}
          onOpen={openProject}
          actions={
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5"
              title="One Excel with a bill register for each project, like the AE Details file"
              onClick={() => setShowWorkbookImport(true)}
            >
              <FileSpreadsheet className="h-4 w-4" />
              Import All Projects
            </Button>
          }
        />
      ) : (
        <div className="glass-panel p-5">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <Button size="sm" variant="outline" className="gap-1.5" onClick={closeProject}>
              <ArrowLeft className="h-4 w-4" />
              All projects
            </Button>
            <h2 className="text-lg font-semibold">
              {projectDetail ? `${projectDetail.project.projectNumber} - ${projectDetail.project.name}` : "Loading project..."}
            </h2>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={!activeProject}
              onClick={() => setEditingProject(true)}
            >
              <Pencil className="h-4 w-4" />
              Edit Project
            </Button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-4 text-sm">
            <div className="rounded-xl border border-border/40 bg-secondary/20 p-3">
              <p className="text-xs text-muted-foreground mb-1">Work Order</p>
              <p className="font-medium">{projectDetail?.project.workOrderNumber || "-"}</p>
            </div>
            <div className="rounded-xl border border-border/40 bg-secondary/20 p-3">
              <p className="text-xs text-muted-foreground mb-1">Project No.</p>
              <p className="font-medium">{projectDetail?.project.projectNumber || "-"}</p>
            </div>
            <div className="rounded-xl border border-border/40 bg-secondary/20 p-3">
              <p className="text-xs text-muted-foreground mb-1">Project Cost</p>
              <p className="font-medium">{projectDetail ? money(projectDetail.project.contractValue) : "-"}</p>
            </div>
            <div className="rounded-xl border border-border/40 bg-secondary/20 p-3">
              <p className="text-xs text-muted-foreground mb-1">Excess Amount</p>
              <p className="font-medium">{activeProject ? money(activeProject.excessAmount) : "-"}</p>
            </div>
            <div className="rounded-xl border border-border/40 bg-secondary/20 p-3">
              <p className="text-xs text-muted-foreground mb-1">Total Project Cost</p>
              <p className="font-medium">{activeProject ? money(activeProject.projectCost + activeProject.excessAmount) : "-"}</p>
            </div>
          </div>

          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-semibold">Bills</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Click a bill to edit it — type the amount passed and GST, TDS and the rest are worked out again.
                RA bills are made in the RA Bills section.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => downloadBillingImportTemplate()}
              >
                <Download className="h-4 w-4" />
                Sample Excel
              </Button>
              <Button
                size="sm"
                variant="secondary"
                className="gap-1.5"
                onClick={() => setShowImportDialog(true)}
              >
                <FileUp className="h-4 w-4" />
                Import Excel
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5" onClick={openAdd}>
                <Plus className="h-4 w-4" />
                Add Bill
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5" asChild>
                <Link to={`/accounts/ra-bills?project=${activeProjectId}`}>
                  <FileText className="h-4 w-4" />
                  RA Bills
                </Link>
              </Button>
            </div>
          </div>

          {loadingEntries ? (
            <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-6">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading bills...
            </p>
          ) : entries.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">No bills yet. Click "Add Bill" to begin.</p>
          ) : (
            <div
              ref={tableBox}
              {...dragScroll}
              className="max-h-[70vh] overflow-auto rounded-xl border border-border/40 cursor-grab active:cursor-grabbing"
              title="Hold the mouse down and drag to move the table"
            >
              <table className="w-full text-sm min-w-[1600px]">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className={`${stickyHead} p-2.5 text-left font-medium`}>Date</th>
                    <th className={`${stickyHead} p-2.5 text-left font-medium`}>RA Bill No.</th>
                    <th className={`${stickyHead} p-2.5 text-left font-medium`}>Bill No.</th>
                    <th className={`${stickyHead} p-2.5 text-left font-medium`}>Month</th>
                    {amountColumns.map((column) => (
                      <th key={column.key} className={`${stickyHead} p-2.5 text-right font-medium`}>
                        {column.label}
                      </th>
                    ))}
                    <th className={`${stickyHead} p-2.5 text-center font-medium`}>Status</th>
                    <th className={`${stickyHead} p-2.5`}>
                      <span className="sr-only">Delete</span>
                    </th>
                    {CREDIT_COLUMNS.map((column) => (
                      <th key={column.key} className={`${stickyHead} p-2.5 text-right font-medium`}>
                        {column.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr
                      key={entry.id}
                      className="border-t border-border/20 hover:bg-secondary/20 cursor-pointer"
                      onClick={() => openEdit(entry)}
                    >
                      <td className="p-2.5 whitespace-nowrap">{formatDate(entry.date)}</td>
                      <td className="p-2.5 whitespace-nowrap">{entry.raBillNo || "—"}</td>
                      <td className="p-2.5">{entry.billNo || "—"}</td>
                      <td className="p-2.5">{entry.month || "—"}</td>
                      {amountColumns.map((column) => (
                        <td
                          key={column.key}
                          className={`p-2.5 text-right tabular-nums${column.key === "totalAmount" ? " font-medium" : ""}`}
                        >
                          {column.key === "cess" && !entry.cess ? "—" : money(entry[column.key])}
                        </td>
                      ))}
                      <td className="p-2.5 text-center">
                        <Badge variant={entry.chequeAmount > 0 ? "default" : "secondary"}>
                          {entry.chequeAmount > 0 ? "Passed" : "Remaining"}
                        </Badge>
                      </td>
                      <td className="p-2.5 text-center">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-destructive hover:text-destructive"
                          title="Delete bill"
                          aria-label={`Delete ${entry.raBillNo || entry.billNo || "bill"}`}
                          disabled={deleteMutation.isPending}
                          onClick={(e) => {
                            e.stopPropagation();
                            confirmDelete(entry);
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                      {CREDIT_COLUMNS.map((column) => (
                        <td key={column.key} className="p-2.5 text-right tabular-nums">
                          {money(entry[column.key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-semibold">
                    <td className={`${stickyFoot} p-2.5 border-t-2 border-border/50 whitespace-nowrap`} colSpan={4}>
                      TOTAL ({entries.length} bills)
                    </td>
                    {amountColumns.map((column) => (
                      <td key={column.key} className={`${stickyFoot} p-2.5 border-t-2 border-border/50 text-right tabular-nums`}>
                        {money(totals[column.key])}
                      </td>
                    ))}
                    <td className={`${stickyFoot} p-2.5 border-t-2 border-border/50`} colSpan={2} />
                    {CREDIT_COLUMNS.map((column) => (
                      <td key={column.key} className={`${stickyFoot} p-2.5 border-t-2 border-border/50 text-right tabular-nums`}>
                        {money(totals[column.key])}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {editingProject && activeProject ? (
        <ProjectEditDialog project={activeProject} onClose={() => setEditingProject(false)} />
      ) : null}

      <Dialog open={showAddBill} onOpenChange={setShowAddBill}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Bill</DialogTitle>
            <DialogDescription>Nothing here is required — fill in whatever applies.</DialogDescription>
          </DialogHeader>
          <BillFormFields
            value={addForm}
            showCess={showCess}
            onChange={(patch) => {
              const changedKey = Object.keys(patch)[0] as keyof BillFormState;
              setAddForm((prev) => applyAutoCalc({ ...prev, ...patch }, changedKey));
            }}
          />
          <DialogFooter className="gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setAddForm(emptyBillForm);
                setShowAddBill(false);
              }}
            >
              Cancel
            </Button>
            <Button disabled={addMutation.isPending} onClick={() => addMutation.mutate()}>
              {addMutation.isPending ? "Saving..." : "Save Bill"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editingBill)} onOpenChange={(open) => !open && setEditingBill(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Bill Details</DialogTitle>
            <DialogDescription>
              {editingBill ? `${editingBill.raBillNo || editingBill.billNo || "Bill"} — edit and save, or delete.` : ""}
            </DialogDescription>
          </DialogHeader>
          <BillFormFields
            value={editForm}
            showCess={showCess}
            onChange={(patch) => {
              const changedKey = Object.keys(patch)[0] as keyof BillFormState;
              setEditForm((prev) => applyAutoCalc({ ...prev, ...patch }, changedKey));
            }}
          />
          <DialogFooter className="gap-2 sm:justify-between">
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive gap-1.5"
              disabled={deleteMutation.isPending}
              onClick={() => editingBill && confirmDelete(editingBill)}
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </Button>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setEditingBill(null)}>
                Cancel
              </Button>
              <Button disabled={updateMutation.isPending} onClick={() => updateMutation.mutate()}>
                {updateMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {activeProjectId ? (
        <BillImportDialog
          open={showImportDialog}
          onOpenChange={setShowImportDialog}
          projectId={activeProjectId}
          projectLabel={projectDetail?.project.projectNumber}
          onImported={refresh}
        />
      ) : null}
      <BillWorkbookImportDialog open={showWorkbookImport} onOpenChange={setShowWorkbookImport} projects={eligibleProjects} />
    </PageWrapper>
  );
}
