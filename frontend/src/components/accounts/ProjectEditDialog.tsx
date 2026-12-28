import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import type { AccountsProject, AccountsProjectDetail } from "@/lib/domain";

type DetailField = { key: AccountsProjectDetail; label: string; date?: boolean; wide?: boolean };

const DETAIL_GROUPS: Array<{ title: string; fields: DetailField[] }> = [
  {
    title: "Work",
    fields: [
      { key: "nameOfWork", label: "Name of Work", wide: true },
      { key: "locationDistrict", label: "Location / District" },
      { key: "state", label: "State" },
      { key: "costCentreDepartment", label: "Cost Centre Department" },
      { key: "hodDirectorName", label: "HOD / Director" },
      { key: "projectStartingDate", label: "Start Date", date: true },
      { key: "projectCompletionDate", label: "Completion Date", date: true },
      { key: "agreementNumber", label: "Agreement No." },
      { key: "agreementDate", label: "Agreement Date", date: true }
    ]
  },
  {
    title: "Billing and contact",
    fields: [
      { key: "billingName", label: "Billing Name", wide: true },
      { key: "addressWithPincode", label: "Address", wide: true },
      { key: "pincode", label: "Pincode" },
      { key: "gstNumber", label: "GST No." },
      { key: "panTanNumber", label: "PAN / TAN No." },
      { key: "contactName", label: "Contact Name" },
      { key: "designation", label: "Designation" },
      { key: "department", label: "Department" },
      { key: "contactNumber", label: "Contact No." },
      { key: "email", label: "Email" }
    ]
  },
  {
    title: "EMD and guarantee",
    fields: [
      { key: "emdAmount", label: "EMD Amount" },
      { key: "pgSdAmount", label: "PG / SD Amount" },
      { key: "pgDate", label: "PG Date", date: true },
      { key: "pgExpiryDate", label: "PG Expiry Date", date: true }
    ]
  }
];

const NO_DETAILS = Object.fromEntries(DETAIL_GROUPS.flatMap((g) => g.fields.map((f) => [f.key, ""]))) as AccountsProject["details"];

/** Adds a project (`project` null) or changes its details; mount it only while it is open, so it starts from the project's saved details. */
export function ProjectEditDialog({ project, onClose }: { project: AccountsProject | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: project?.name ?? "",
    projectNumber: project?.projectNumber ?? "",
    projectCost: project?.projectCost ? String(project.projectCost) : "",
    excessAmount: project?.excessAmount ? String(project.excessAmount) : "",
    clientName: project?.clientName ?? "",
    workOrderNumber: project?.workOrderNumber ?? "",
    workOrderDate: project?.workOrderDate?.slice(0, 10) ?? "",
    details: project?.details ?? NO_DETAILS
  });
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        projectCost: Number(form.projectCost) || 0,
        excessAmount: Number(form.excessAmount) || 0,
        workOrderDate: form.workOrderDate || null
      };
      return project ? api.updateAccountsProject(project.id, payload) : api.addAccountsProject(payload);
    },
    onSuccess: () => {
      toast.success(project ? "Project saved" : "Project added");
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
          <DialogTitle>{project ? "Edit Project" : "Add Project"}</DialogTitle>
          <DialogDescription>
            {project
              ? "The changes show in every section that uses this project."
              : "Only the name and number are needed now. The rest can be filled in later with Edit."}
          </DialogDescription>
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
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="project-excess">Excess Amount (without GST)</Label>
              <Input
                id="project-excess"
                type="number"
                min="0"
                step="0.01"
                value={form.excessAmount}
                onChange={(e) => set({ excessAmount: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-client">Client</Label>
              <Input id="project-client" value={form.clientName} onChange={(e) => set({ clientName: e.target.value })} />
            </div>
          </div>
          <details className="rounded-xl border border-border/40 p-3">
            <summary className="cursor-pointer text-sm font-medium">All other details</summary>
            {DETAIL_GROUPS.map((group) => (
              <fieldset key={group.title} className="mt-4 grid gap-4 sm:grid-cols-2">
                <legend className="mb-2 text-sm font-semibold">{group.title}</legend>
                {group.fields.map(({ key, label, date, wide }) => (
                  <div key={key} className={`space-y-1.5${wide ? " sm:col-span-2" : ""}`}>
                    <Label htmlFor={`project-${key}`}>{label}</Label>
                    <Input
                      id={`project-${key}`}
                      type={date ? "date" : "text"}
                      value={form.details[key]}
                      onChange={(e) => set({ details: { ...form.details, [key]: e.target.value } })}
                    />
                  </div>
                ))}
              </fieldset>
            ))}
          </details>
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving..." : project ? "Save Changes" : "Add Project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
