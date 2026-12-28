import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import type { AccountsProject } from "@/lib/domain";

/** Changes a project's details; mount it only while it is open, so it starts from the project's saved details. */
export function ProjectEditDialog({ project, onClose }: { project: AccountsProject; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: project.name,
    projectNumber: project.projectNumber,
    projectCost: project.projectCost ? String(project.projectCost) : "",
    clientName: project.clientName,
    workOrderNumber: project.workOrderNumber,
    workOrderDate: project.workOrderDate?.slice(0, 10) ?? ""
  });
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));

  const save = useMutation({
    mutationFn: () =>
      api.updateAccountsProject(project.id, {
        ...form,
        projectCost: Number(form.projectCost) || 0,
        workOrderDate: form.workOrderDate || null
      }),
    onSuccess: () => {
      toast.success("Project saved");
      onClose();
      // The name, number and cost show in almost every section, so everything is loaded again.
      void queryClient.invalidateQueries();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save the project")
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Project</DialogTitle>
          <DialogDescription>The changes show in every section that uses this project.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="project-name">Project Name</Label>
            <Input id="project-name" required minLength={2} value={form.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="project-number">Project No.</Label>
              <Input
                id="project-number"
                required
                value={form.projectNumber}
                onChange={(e) => set({ projectNumber: e.target.value.toUpperCase() })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-cost">Project Cost (without GST)</Label>
              <Input
                id="project-cost"
                type="number"
                min="0"
                step="0.01"
                value={form.projectCost}
                onChange={(e) => set({ projectCost: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-work-order">Work Order No.</Label>
              <Input
                id="project-work-order"
                value={form.workOrderNumber}
                onChange={(e) => set({ workOrderNumber: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-work-order-date">Work Order Date</Label>
              <Input
                id="project-work-order-date"
                type="date"
                value={form.workOrderDate}
                onChange={(e) => set({ workOrderDate: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="project-client">Client</Label>
            <Input id="project-client" value={form.clientName} onChange={(e) => set({ clientName: e.target.value })} />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
