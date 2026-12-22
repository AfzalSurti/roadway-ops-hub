import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageWrapper } from "@/components/PageWrapper";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BillToCard } from "@/components/billing/BillToCard";
import { BillSetupDialog } from "@/components/billing/BillSetupDialog";
import { BillSummaryDialog } from "@/components/billing/BillSummaryDialog";
import { DetailedBillDialog } from "@/components/billing/DetailedBillDialog";
import { api } from "@/lib/api";
import type { ProjectBillingEntry } from "@/lib/domain";
import { FileText, ListTree, Loader2, Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value || 0);
}

function formatDate(value: string | null) {
  if (!value) return "No date";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "No date"
    : date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

/** Making, printing and deleting a project's RA bills. The amounts passed and paid are kept on the Billing page. */
export default function AccountsRaBills() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showSetup, setShowSetup] = useState(false);
  const [summaryBill, setSummaryBill] = useState<ProjectBillingEntry | null>(null);
  /** The RA bill being made (entry: null) or changed; null = dialog closed. */
  const [detailedBill, setDetailedBill] = useState<{ entry: ProjectBillingEntry | null } | null>(null);

  const { data: projects = [], isLoading: loadingProjects } = useQuery({
    queryKey: ["billing-projects"],
    queryFn: () => api.getFinancialProjects(),
    staleTime: 5 * 60 * 1000
  });

  const projectFromUrl = searchParams.get("project") || "";
  const projectId = projects.some((p) => p.id === projectFromUrl) ? projectFromUrl : projects[0]?.id || "";

  const { data: projectDetail } = useQuery({
    queryKey: ["billing-project-detail", projectId],
    queryFn: () => api.getProjectFinancial(projectId),
    enabled: Boolean(projectId)
  });

  const { data: entries = [], isLoading: loadingEntries } = useQuery({
    queryKey: ["billing-entries", projectId],
    queryFn: () => api.getProjectBillingEntries(projectId),
    enabled: Boolean(projectId)
  });

  const { data: contract = null, isSuccess: contractLoaded } = useQuery({
    queryKey: ["billing-contract", projectId],
    queryFn: () => api.getBillingContract(projectId),
    enabled: Boolean(projectId)
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["billing-entries", projectId] });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteProjectBillingEntry(id),
    onSuccess: async () => {
      toast.success("RA bill deleted");
      await refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed to delete")
  });

  const raBills = entries.filter((entry) => entry.isDetailed);
  const latestId = raBills[raBills.length - 1]?.id;

  return (
    <PageWrapper>
      <div className="page-header">
        <h1 className="page-title inline-flex items-center gap-2">
          <FileText className="h-6 w-6" /> RA Bills
        </h1>
        <p className="page-subtitle">
          Make a project's RA bills from its Bill Setup, then preview and download them. Amounts passed and payments are
          entered on the Billing page.
        </p>
      </div>

      <div className="glass-panel p-4 mb-6">
        <label className="text-sm font-medium mb-2 block">Select Project</label>
        <select
          value={projectId}
          onChange={(e) => setSearchParams({ project: e.target.value })}
          className="w-full max-w-xl px-4 py-2.5 rounded-xl bg-secondary/50 border border-border/50"
        >
          {loadingProjects ? <option>Loading projects...</option> : null}
          {!loadingProjects && projects.length === 0 ? <option value="">No eligible projects</option> : null}
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.projectNumber} - {project.name}
            </option>
          ))}
        </select>
      </div>

      {!projectId ? (
        <div className="glass-panel p-8 text-sm text-muted-foreground">Select a project to continue.</div>
      ) : (
        <div className="glass-panel p-5">
          {projectDetail ? <BillToCard key={projectDetail.project.id} project={projectDetail.project} /> : null}

          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-semibold">RA Bills</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {contractLoaded && !contract
                  ? "Fill in Bill Setup once to make RA bills from staff and rates."
                  : "Only the latest RA bill can be changed or deleted — later bills are worked out on top of earlier ones."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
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
              <Loader2 className="h-4 w-4 animate-spin" /> Loading RA bills...
            </p>
          ) : raBills.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">No RA bills yet. Click "Make RA Bill" to begin.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border/40">
              <table className="w-full text-sm min-w-[900px]">
                <thead>
                  <tr className="bg-secondary/30 text-muted-foreground">
                    <th className="p-2.5 text-left font-medium">Date</th>
                    <th className="p-2.5 text-left font-medium">RA Bill No.</th>
                    <th className="p-2.5 text-left font-medium">Month</th>
                    <th className="p-2.5 text-right font-medium">Basic Amt Claimed</th>
                    <th className="p-2.5 text-right font-medium">GST</th>
                    <th className="p-2.5 text-right font-medium">Total Amount</th>
                    <th className="p-2.5 text-center font-medium">Status</th>
                    <th className="p-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {raBills.map((entry) => {
                    const settled = entry.basicAmountPassed > 0 || entry.chequeAmount > 0;
                    const isLatest = entry.id === latestId;
                    return (
                      <tr key={entry.id} className="border-t border-border/20">
                        <td className="p-2.5 whitespace-nowrap">{formatDate(entry.date)}</td>
                        <td className="p-2.5 whitespace-nowrap">{entry.raBillNo || "—"}</td>
                        <td className="p-2.5">{entry.month || "—"}</td>
                        <td className="p-2.5 text-right tabular-nums">{money(entry.basicAmountClaimed)}</td>
                        <td className="p-2.5 text-right tabular-nums">{money(entry.gstAmount)}</td>
                        <td className="p-2.5 text-right tabular-nums font-medium">{money(entry.totalAmount)}</td>
                        <td className="p-2.5 text-center">
                          <Badge variant={settled ? "default" : "secondary"}>{settled ? "Passed" : "Raised"}</Badge>
                        </td>
                        <td className="p-2.5">
                          <div className="flex justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 px-2 text-xs"
                              disabled={!contract}
                              onClick={() => setSummaryBill(entry)}
                            >
                              <ListTree className="h-3.5 w-3.5" /> Summary
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 px-2 text-xs"
                              disabled={!contract || !isLatest || settled}
                              title={
                                settled
                                  ? "The client has passed or paid this bill"
                                  : isLatest
                                    ? undefined
                                    : "Only the latest RA bill can be changed"
                              }
                              onClick={() => setDetailedBill({ entry })}
                            >
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 px-2 text-xs text-destructive hover:text-destructive"
                              disabled={!isLatest || deleteMutation.isPending}
                              title={isLatest ? undefined : "Only the latest RA bill can be deleted"}
                              onClick={() => {
                                if (window.confirm(`Delete ${entry.raBillNo || "this RA bill"}? This can't be undone.`)) {
                                  deleteMutation.mutate(entry.id);
                                }
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {projectId ? (
        <BillSetupDialog
          open={showSetup}
          onOpenChange={setShowSetup}
          projectId={projectId}
          contract={contract}
          entries={entries}
        />
      ) : null}

      {contract ? (
        <DetailedBillDialog
          open={Boolean(detailedBill)}
          onOpenChange={(open) => !open && setDetailedBill(null)}
          projectId={projectId}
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
    </PageWrapper>
  );
}
