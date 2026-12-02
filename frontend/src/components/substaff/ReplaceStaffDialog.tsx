import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { SubStaffAssignment } from "@/lib/domain";
import { invalidateSubStaffViews, isOpenSlotName, remainingMmBySide } from "@/lib/sub-staff-ui";
import {
  SubStaffFormFields,
  emptySubStaffForm,
  subStaffFormToPayload,
  applySubStaffDefaults,
  type ProjectOption,
  type SubStaffFormState
} from "@/components/substaff/SubStaffFormFields";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, UserCog } from "lucide-react";
import { toast } from "sonner";

function round2(value: number) {
  return Math.round((value || 0) * 100) / 100;
}

/** YYYY-MM-DD plus one day, using local-date arithmetic (matches SubStaffFormFields' own date math). */
function addOneDay(value: string): string {
  if (!value) return "";
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(y, m - 1, d + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function todayInput(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function toDateInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

/** Ends one person's assignment on a chosen date (preserved as history, status LEFT) and opens a
 * prefilled new assignment for whoever takes over the same slot — same project, designation, rate and
 * period/phase numbers, starting the day after, with the remaining man-months carried over as their
 * starting balance. Opened from an individual project's staff list. */
export function ReplaceStaffDialog({
  assignment,
  onClose,
  designationOptions,
  staffNameOptions,
  projectOptions
}: {
  assignment: SubStaffAssignment | null;
  onClose: () => void;
  designationOptions: string[];
  staffNameOptions: string[];
  projectOptions: ProjectOption[];
}) {
  const queryClient = useQueryClient();
  // Same options query the main page uses (cached) — brings in roster names and each person's project load.
  const { data: liveOptions } = useQuery({ queryKey: ["sub-staff-options"], queryFn: () => api.getSubStaffOptions() });
  const [lastDay, setLastDay] = useState(todayInput());
  const [newForm, setNewForm] = useState<SubStaffFormState>(emptySubStaffForm);

  // Someone already Left (with MM balance still open): their record isn't touched again — the new
  // person simply takes over the unused balance.
  const alreadyLeft = assignment?.status === "LEFT";
  const inherited = assignment ? remainingMmBySide(assignment) : { construction: 0, dlp: 0, unsplit: 0 };
  // A Left record's End Date is the day that person left, not the project's — take the project's own
  // end date (the one most of its records share) for whoever takes over.
  const { data: periods = [] } = useQuery({
    queryKey: ["sub-staff-project-periods"],
    queryFn: () => api.getSubStaffProjectPeriods(),
    enabled: alreadyLeft
  });
  const projectEndDate =
    periods.find((p) => p.siteName.trim().toLowerCase() === assignment?.siteName.trim().toLowerCase())?.endDate ?? null;

  // If an open "TO BE NAME" slot was auto-opened for this Left person's position, the new person fills
  // that slot rather than creating a second record for the same leftover MM.
  const { data: siteRows = [] } = useQuery({
    queryKey: ["sub-staff-project-profile", assignment?.siteName ?? ""],
    queryFn: () => api.getSubStaffAssignments({ siteName: assignment?.siteName }),
    enabled: alreadyLeft
  });
  const openSlot = alreadyLeft
    ? siteRows.find(
        (r) =>
          r.status === "ACTIVE" &&
          isOpenSlotName(r.staffName) &&
          r.siteName.trim().toLowerCase() === assignment?.siteName.trim().toLowerCase() &&
          r.designation.trim().toLowerCase() === assignment?.designation.trim().toLowerCase()
      )
    : undefined;

  useEffect(() => {
    if (!assignment) return;
    const leftOn = assignment.status === "LEFT" ? toDateInput(assignment.endDate) : "";
    const defaultLastDay = leftOn || todayInput();
    setLastDay(defaultLastDay);
    const left = remainingMmBySide(assignment);
    const joinDate = leftOn && addOneDay(leftOn) < todayInput() ? todayInput() : addOneDay(defaultLastDay);
    setNewForm({
      ...emptySubStaffForm,
      projectId: assignment.projectId || "",
      siteName: assignment.siteName,
      projectNumber: assignment.projectNumber || "",
      designation: assignment.designation,
      coOrdinator: assignment.coOrdinator,
      rate: assignment.rate ? String(assignment.rate) : "",
      constructionPeriodMonths: assignment.constructionPeriodMonths ? String(assignment.constructionPeriodMonths) : "",
      dlpMonths: assignment.dlpMonths ? String(assignment.dlpMonths) : "",
      eotMonths: assignment.eotMonths ? String(assignment.eotMonths) : "",
      totalPeriodMonths: assignment.totalPeriodMonths ? String(assignment.totalPeriodMonths) : "",
      // Start Date is the project's commencement — it drives the phase and remaining months — so the
      // new person keeps it; their joining date is recorded in the remark.
      startDate: toDateInput(assignment.startDate),
      endDate: toDateInput(assignment.status === "LEFT" ? projectEndDate : assignment.endDate),
      // The unused balance carries over on the same sides (Construction / DLP).
      mmConstruction: left.construction ? String(left.construction) : "",
      mmDlp: left.dlp ? String(left.dlp) : "",
      totalMm: String(round2(left.construction + left.dlp + left.unsplit)),
      usedMm: "0",
      remark: `Replacement for ${assignment.staffName} (left ${defaultLastDay}, joined ${joinDate})`,
      eotAppliesTo: assignment.eotAppliesTo,
      clientCategory: assignment.clientCategory,
      lastBilledMonth: toDateInput(assignment.lastBilledMonth),
      lastBilledDate: toDateInput(assignment.lastBilledDate)
    });
  }, [assignment, projectEndDate]);

  const replaceMutation = useMutation({
    mutationFn: async () => {
      if (!assignment) return;
      if (assignment.status !== "LEFT") {
        await api.updateSubStaffAssignment(assignment.id, {
          endDate: lastDay,
          status: "LEFT"
        });
      }
      if (openSlot) await api.updateSubStaffAssignment(openSlot.id, subStaffFormToPayload(newForm));
      else await api.createSubStaffAssignment(subStaffFormToPayload(newForm));
    },
    onSuccess: async () => {
      toast.success(
        openSlot
          ? "Replacement recorded — the open position has been filled"
          : "Replacement recorded — the previous assignment is kept as history"
      );
      await invalidateSubStaffViews(queryClient);
      onClose();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not record the replacement")
  });

  return (
    <Dialog open={Boolean(assignment)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="inline-flex items-center gap-2">
            <UserCog className="h-5 w-5" />
            Replace {assignment?.staffName}
          </DialogTitle>
          <DialogDescription>
            {alreadyLeft
              ? `${assignment?.staffName} has already left ${assignment?.siteName} with ${(
                  (assignment?.totalMm ?? 0) - (assignment?.usedMm ?? 0)
                ).toFixed(2)} MM still unused (${inherited.construction.toFixed(2)} Construction + ${inherited.dlp.toFixed(2)} DLP${
                  inherited.unsplit ? ` + ${inherited.unsplit.toFixed(2)} not split` : ""
                }). Their record stays as history; the new person below takes over that balance.`
              : `${assignment?.staffName}'s record as ${assignment?.designation || "—"} on ${assignment?.siteName} is kept, marked Left as of their last day. The new person below takes over the same slot from the next day, starting with the remaining balance.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className={alreadyLeft ? "hidden" : undefined}>
            <label className="text-xs text-muted-foreground mb-1 block">
              {assignment?.staffName}'s last day on this assignment
            </label>
            <input
              type="date"
              value={lastDay}
              onChange={(e) => {
                const value = e.target.value;
                setLastDay(value);
                setNewForm((prev) => ({
                  ...prev,
                  remark: `Replacement for ${assignment?.staffName} (left ${value}, joined ${addOneDay(value)})`
                }));
              }}
              className="w-full max-w-[220px] px-3 py-2 rounded-xl bg-secondary/50 border border-border/50 text-sm"
            />
          </div>

          <div>
            <p className="text-xs font-medium text-muted-foreground mb-2">New staff member (takes over this slot)</p>
            <SubStaffFormFields
              value={newForm}
              onChange={(patch) => {
                const changedKey = Object.keys(patch)[0] as keyof SubStaffFormState;
                setNewForm((prev) => applySubStaffDefaults({ ...prev, ...patch }, changedKey));
              }}
              designationOptions={designationOptions}
              staffNameOptions={liveOptions?.staffNames ?? staffNameOptions}
              projectOptions={projectOptions}
              staffHints={liveOptions?.staffHints}
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!newForm.staffName.trim() || replaceMutation.isPending}
            onClick={() => replaceMutation.mutate()}
          >
            {replaceMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-1" /> Saving…
              </>
            ) : (
              "Confirm replacement"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
