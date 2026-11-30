import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { SubStaffAssignment } from "@/lib/domain";
import { invalidateSubStaffViews } from "@/lib/sub-staff-ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  SubStaffFormFields,
  applySubStaffDefaults,
  emptySubStaffForm,
  subStaffFormFromEntry,
  subStaffFormToPayload,
  type ProjectOption,
  type SubStaffFormState
} from "@/components/substaff/SubStaffFormFields";

/**
 * Add or edit one staff record from anywhere (e.g. a project's popup) — the same full form as Data
 * Entry. Editing: pass `entry`. Adding: pass `addTemplate` (e.g. prefilled with the project, so a new
 * person lands on it straight away). Neither: closed.
 */
export function SubStaffRecordDialog({
  entry,
  addTemplate,
  onClose,
  projectOptions
}: {
  entry: SubStaffAssignment | null;
  addTemplate: Partial<SubStaffFormState> | null;
  onClose: () => void;
  projectOptions: ProjectOption[];
}) {
  const queryClient = useQueryClient();
  const open = Boolean(entry || addTemplate);
  const [form, setForm] = useState<SubStaffFormState>(emptySubStaffForm);

  useEffect(() => {
    if (entry) setForm(subStaffFormFromEntry(entry));
    else if (addTemplate) setForm(applySubStaffDefaults({ ...emptySubStaffForm, ...addTemplate }));
  }, [entry, addTemplate]);

  const { data: options } = useQuery({
    queryKey: ["sub-staff-options"],
    queryFn: () => api.getSubStaffOptions(),
    enabled: open
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      entry
        ? api.updateSubStaffAssignment(entry.id, subStaffFormToPayload(form))
        : api.createSubStaffAssignment(subStaffFormToPayload(form)),
    onSuccess: async () => {
      toast.success(entry ? "Staff record saved" : "Staff record added");
      await invalidateSubStaffViews(queryClient);
      onClose();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save")
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.deleteSubStaffAssignment(entry?.id ?? ""),
    onSuccess: async () => {
      toast.success("Staff record deleted");
      await invalidateSubStaffViews(queryClient);
      onClose();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not delete")
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{entry ? "Edit Staff Record" : "Add Staff"}</DialogTitle>
          <DialogDescription>
            {entry
              ? `${entry.staffName} — ${entry.designation || "no designation"} @ ${entry.siteName}`
              : `New staff record${form.siteName ? ` on ${form.siteName}` : ""} — project and its period are prefilled.`}
          </DialogDescription>
        </DialogHeader>
        <SubStaffFormFields
          value={form}
          onChange={(patch) => {
            const changedKey = Object.keys(patch)[0] as keyof SubStaffFormState;
            setForm((prev) => applySubStaffDefaults({ ...prev, ...patch }, changedKey));
          }}
          designationOptions={options?.designations ?? []}
          staffNameOptions={options?.staffNames ?? []}
          staffHints={options?.staffHints}
          projectOptions={projectOptions}
        />
        <DialogFooter className="gap-2 sm:justify-between">
          {entry ? (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive gap-1.5"
              disabled={deleteMutation.isPending}
              onClick={() => window.confirm(`Delete ${entry.staffName}'s record on ${entry.siteName}?`) && deleteMutation.mutate()}
            >
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!form.staffName.trim() || saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              {entry ? "Save Changes" : "Add Staff"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
