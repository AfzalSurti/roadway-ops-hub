import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageWrapper } from "@/components/PageWrapper";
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
import { BillToCard } from "@/components/billing/BillToCard";
import { BillSetupDialog } from "@/components/billing/BillSetupDialog";
import { BillSummaryDialog } from "@/components/billing/BillSummaryDialog";
import { DetailedBillDialog } from "@/components/billing/DetailedBillDialog";
import { BillImportDialog } from "@/components/billing/BillImportDialog";
import { downloadBillingImportTemplate } from "@/lib/billing-import";
import { Download, FileUp, Landmark, ListTree, Loader2, Plus, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value || 0);
}

function formatDate(value: string | null) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export default function AccountsBillingLedger() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [showAddBill, setShowAddBill] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [addForm, setAddForm] = useState<BillFormState>(emptyBillForm);
  const [editingBill, setEditingBill] = useState<ProjectBillingEntry | null>(null);
  const [editForm, setEditForm] = useState<BillFormState>(emptyBillForm);
  const [showSetup, setShowSetup] = useState(false);
  const [summaryBill, setSummaryBill] = useState<ProjectBillingEntry | null>(null);
  /** The RA bill being made (entry: null) or changed; null = dialog closed. */
  const [detailedBill, setDetailedBill] = useState<{ entry: ProjectBillingEntry | null } | null>(null);

  const { data: eligibleProjects = [], isLoading: loadingProjects } = useQuery({
    queryKey: ["billing-projects"],
    queryFn: () => api.getFinancialProjects(),
    staleTime: 5 * 60 * 1000
  });

  const projectFromUrl = searchParams.get("project") || "";

  useEffect(() => {
    if (projectFromUrl && eligibleProjects.some((project) => project.id === projectFromUrl)) {
      setSelectedProjectId(projectFromUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectFromUrl, eligibleProjects.length]);

  const activeProjectId = selectedProjectId || projectFromUrl || eligibleProjects[0]?.id || "";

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

  const { data: contract = null, isSuccess: contractLoaded } = useQuery({
    queryKey: ["billing-contract", activeProjectId],
    queryFn: () => api.getBillingContract(activeProjectId),
    enabled: Boolean(activeProjectId)
  });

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
    () => ({
      basicAmountClaimed: entries.reduce((s, e) => s + (e.basicAmountClaimed || 0), 0),
      totalAmount: entries.reduce((s, e) => s + (e.totalAmount || 0), 0),
      chequeAmount: entries.reduce((s, e) => s + (e.chequeAmount || 0), 0)
    }),
    [entries]
  );

  function openEdit(entry: ProjectBillingEntry) {
    setEditingBill(entry);
    setEditForm(billFormFromEntry(entry));
  }

  return (
    <PageWrapper>
      <div className="page-header">
        <h1 className="page-title inline-flex items-center gap-2">
          <Landmark className="h-6 w-6" /> Billing
        </h1>
        <p className="page-subtitle">Per-project RA bill ledger — claim, GST, and payment received breakdown.</p>
      </div>

      <div className="glass-panel p-4 mb-6">
        <label className="text-sm font-medium mb-2 block">Select Project</label>
        <select
          value={activeProjectId}
          onChange={(e) => setSelectedProjectId(e.target.value)}
          className="w-full max-w-xl px-4 py-2.5 rounded-xl bg-secondary/50 border border-border/50"
        >
          {loadingProjects ? <option>Loading projects...</option> : null}
          {!loadingProjects && eligibleProjects.length === 0 ? <option value="">No eligible projects</option> : null}
          {!loadingProjects &&
            eligibleProjects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.projectNumber} - {project.name}
              </option>
            ))}
        </select>
      </div>

      {!activeProjectId ? (
        <div className="glass-panel p-8 text-sm text-muted-foreground">Select a project to continue.</div>
      ) : (
        <div className="glass-panel p-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4 text-sm">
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
          </div>

          {projectDetail ? <BillToCard key={projectDetail.project.id} project={projectDetail.project} /> : null}

          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-semibold">Bills</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Click a bill to view or edit its full details.
                {contractLoaded && !contract ? " Fill in Bill Setup once to make RA bills from staff and rates." : ""}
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
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setShowAddBill(true)}>
                <Plus className="h-4 w-4" />
                Add Bill
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={!contractLoaded || loadingEntries}
                onClick={() => setShowSetup(true)}
              >
                <Settings2 className="h-4 w-4" />
                Bill Setup
              </Button>
              <Button
                size="sm"
                className="gap-1.5"
                disabled={!contract || loadingEntries}
                title={contract ? undefined : "Fill in the Bill Setup first"}
                onClick={() => setDetailedBill({ entry: null })}
              >
                <Plus className="h-4 w-4" />
                Make RA Bill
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
            <div className="overflow-x-auto rounded-xl border border-border/40">
              <table className="w-full text-sm min-w-[1550px]">
                <thead>
                  <tr className="bg-secondary/30 text-muted-foreground">
                    <th className="p-2.5 text-left font-medium">Date</th>
                    <th className="p-2.5 text-left font-medium">RA Bill No.</th>
                    <th className="p-2.5 text-left font-medium">Bill No.</th>
                    <th className="p-2.5 text-left font-medium">Month</th>
                    <th className="p-2.5 text-right font-medium">Basic Amt Claimed</th>
                    <th className="p-2.5 text-right font-medium">Basic Amt Passed</th>
                    <th className="p-2.5 text-right font-medium">18% GST</th>
                    <th className="p-2.5 text-right font-medium">Total Amount</th>
                    <th className="p-2.5 text-right font-medium">Credit Amt</th>
                    <th className="p-2.5 text-right font-medium">GST on Credit</th>
                    <th className="p-2.5 text-right font-medium">Credit Total</th>
                    <th className="p-2.5 text-right font-medium">TDS</th>
                    <th className="p-2.5 text-right font-medium">SD / Retention</th>
                    <th className="p-2.5 text-right font-medium">GST (Ded.)</th>
                    <th className="p-2.5 text-right font-medium">Amt to Receive</th>
                    <th className="p-2.5 text-right font-medium">Chq. Amt</th>
                    <th className="p-2.5 text-right font-medium">Amt Hold</th>
                    <th className="p-2.5 text-right font-medium">GST Received</th>
                    <th className="p-2.5 text-center font-medium">Status</th>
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
                      <td className="p-2.5 whitespace-nowrap">
                        {entry.raBillNo || "—"}
                        {entry.isDetailed && contract ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="ml-2 h-6 gap-1 px-2 text-xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSummaryBill(entry);
                            }}
                          >
                            <ListTree className="h-3.5 w-3.5" /> Summary
                          </Button>
                        ) : null}
                      </td>
                      <td className="p-2.5">{entry.billNo || "—"}</td>
                      <td className="p-2.5">{entry.month || "—"}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(entry.basicAmountClaimed)}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(entry.basicAmountPassed)}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(entry.gstAmount)}</td>
                      <td className="p-2.5 text-right tabular-nums font-medium">{money(entry.totalAmount)}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(entry.creditAmount)}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(entry.creditGst)}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(entry.creditTotal)}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(entry.tds)}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(entry.sdRetention)}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(entry.gstDeduction)}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(entry.amountToReceive)}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(entry.chequeAmount)}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(entry.amountHold)}</td>
                      <td className="p-2.5 text-right tabular-nums">{money(entry.gstReceived)}</td>
                      <td className="p-2.5 text-center">
                        <Badge variant={entry.chequeAmount > 0 ? "default" : "secondary"}>
                          {entry.chequeAmount > 0 ? "Passed" : "Remaining"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border/50 bg-secondary/30 font-semibold">
                    <td className="p-2.5" colSpan={4}>
                      TOTAL ({entries.length} bills)
                    </td>
                    <td className="p-2.5 text-right tabular-nums">{money(totals.basicAmountClaimed)}</td>
                    <td className="p-2.5" colSpan={2} />
                    <td className="p-2.5 text-right tabular-nums">{money(totals.totalAmount)}</td>
                    <td className="p-2.5" colSpan={3} />
                    <td className="p-2.5" colSpan={4} />
                    <td className="p-2.5 text-right tabular-nums">{money(totals.chequeAmount)}</td>
                    <td className="p-2.5" colSpan={3} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      <Dialog open={showAddBill} onOpenChange={setShowAddBill}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Bill</DialogTitle>
            <DialogDescription>Nothing here is required — fill in whatever applies.</DialogDescription>
          </DialogHeader>
          <BillFormFields
            value={addForm}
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
              onClick={() => {
                if (editingBill && window.confirm("Delete this bill?")) deleteMutation.mutate(editingBill.id);
              }}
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
        <BillSetupDialog
          open={showSetup}
          onOpenChange={setShowSetup}
          projectId={activeProjectId}
          contract={contract}
          entries={entries}
        />
      ) : null}

      {contract ? (
        <DetailedBillDialog
          open={Boolean(detailedBill)}
          onOpenChange={(open) => !open && setDetailedBill(null)}
          projectId={activeProjectId}
          contract={contract}
          entries={entries}
          editing={detailedBill?.entry ?? null}
          onSaved={refresh}
        />
      ) : null}

      {summaryBill && contract ? (
        <BillSummaryDialog
          entry={summaryBill}
          contract={contract}
          entries={entries}
          project={projectDetail?.project}
          onClose={() => setSummaryBill(null)}
          onEdit={() => {
            setDetailedBill({ entry: summaryBill });
            setSummaryBill(null);
          }}
        />
      ) : null}

      {activeProjectId ? (
        <BillImportDialog
          open={showImportDialog}
          onOpenChange={setShowImportDialog}
          projectId={activeProjectId}
          projectLabel={projectDetail?.project.projectNumber}
          onImported={refresh}
        />
      ) : null}
    </PageWrapper>
  );
}
