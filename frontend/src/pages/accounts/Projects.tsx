import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderKanban, Loader2, Pencil, Plus, Receipt, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageWrapper } from "@/components/PageWrapper";
import { ProjectEditDialog } from "@/components/accounts/ProjectEditDialog";
import { ProjectFilterBar, useProjectFilters } from "@/components/ProjectBrowser";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { AccountsProject } from "@/lib/domain";

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value || 0);
}

/** Every project with its details, to edit or delete. */
export default function AccountsProjects() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AccountsProject | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<AccountsProject | null>(null);

  const { data: projects = [], isLoading, isError } = useQuery({
    queryKey: ["accounts-projects"],
    queryFn: () => api.getAccountsProjects()
  });
  const filters = useProjectFilters(
    projects,
    (p) => p.projectNumber,
    (p) => `${p.projectNumber} ${p.name} ${p.clientName} ${p.workOrderNumber}`
  );

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteProject(id),
    onSuccess: () => {
      toast.success("Project deleted");
      setDeleting(null);
      void queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not delete the project")
  });

  return (
    <PageWrapper>
      <div className="page-header">
        <h1 className="page-title inline-flex items-center gap-2">
          <FolderKanban className="h-6 w-6" /> Projects
        </h1>
        <p className="page-subtitle">All projects with their details. What you change here shows in every section.</p>
        <Button size="sm" className="gap-1.5 mt-3" onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" /> Add Project
        </Button>
      </div>

      <ProjectFilterBar filters={filters} total={projects.length} placeholder="Search number, name, client or work order..." />
      <div className="glass-panel p-4">
        {isLoading ? (
          <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-6">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading projects...
          </p>
        ) : isError ? (
          <p className="text-sm text-destructive py-8 text-center">Could not load the projects. Refresh the page to try again.</p>
        ) : filters.filtered.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">
            {projects.length === 0 ? "No projects yet." : "No projects match these filters."}
          </p>
        ) : (
          <div className="overflow-auto max-h-[70vh] rounded-xl border border-border/40">
            <table className="w-full text-sm min-w-[900px]">
              <thead className="sticky top-0 z-10 bg-muted text-muted-foreground">
                <tr>
                  <th className="p-2.5 text-left font-medium">Project No.</th>
                  <th className="p-2.5 text-left font-medium">Project Name</th>
                  <th className="p-2.5 text-left font-medium">Client</th>
                  <th className="p-2.5 text-left font-medium">Work Order</th>
                  <th className="p-2.5 text-right font-medium">Project Cost</th>
                  <th className="p-2.5 text-right font-medium">Excess Amount</th>
                  <th className="p-2.5 text-right font-medium">Bills</th>
                  <th className="sticky right-0 bg-muted p-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filters.filtered.map((project) => (
                  <tr key={project.id} className="border-t border-border/20 hover:bg-secondary/20">
                    <td className="p-2.5 whitespace-nowrap font-medium">{project.projectNumber || "—"}</td>
                    <td className="p-2.5">{project.name}</td>
                    <td className="p-2.5">{project.clientName || "—"}</td>
                    <td className="p-2.5">
                      {project.workOrderNumber || "—"}
                      {project.workOrderDate ? (
                        <span className="block text-xs text-muted-foreground">
                          {new Date(project.workOrderDate).toLocaleDateString("en-IN")}
                        </span>
                      ) : null}
                    </td>
                    <td className="p-2.5 text-right tabular-nums">{money(project.projectCost)}</td>
                    <td className="p-2.5 text-right tabular-nums">{money(project.excessAmount)}</td>
                    <td className="p-2.5 text-right tabular-nums">{project.billsCount}</td>
                    <td className="sticky right-0 bg-card p-2.5 text-right whitespace-nowrap">
                      <Button size="icon" variant="ghost" className="h-8 w-8" asChild>
                        <Link
                          to={`/accounts/billing?project=${project.id}`}
                          title="Open billing"
                          aria-label={`Open billing of ${project.name}`}
                        >
                          <Receipt className="h-4 w-4" />
                        </Link>
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        title="Edit project"
                        aria-label={`Edit ${project.name}`}
                        onClick={() => setEditing(project)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        title="Delete project"
                        aria-label={`Delete ${project.name}`}
                        onClick={() => setDeleting(project)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {adding ? <ProjectEditDialog project={null} onClose={() => setAdding(false)} /> : null}
      {editing ? <ProjectEditDialog project={editing} onClose={() => setEditing(null)} /> : null}

      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this project?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.projectNumber ? `${deleting.projectNumber} - ` : ""}
              {deleting?.name} will be deleted for everyone, with its{" "}
              {deleting?.billsCount ? `${deleting.billsCount} bills, ` : ""}bill setup, requisition form and financial
              plans. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={remove.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (deleting) remove.mutate(deleting.id);
              }}
            >
              {remove.isPending ? "Deleting..." : "Delete Project"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageWrapper>
  );
}
