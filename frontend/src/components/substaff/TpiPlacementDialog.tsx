import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Plus, Sparkles, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { TpiStaffMember } from "@/lib/domain";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value || 0);
}

const PHASE_LABEL: Record<string, string> = { CONSTRUCTION: "Construction", DLP: "DLP", COMPLETED: "Completed" };

/**
 * Where a roster person could be placed, matched by designation — open ("TO BE NAME") positions first,
 * which can be filled in one click. The answer is saved per person: reopening shows it again at no AI
 * cost, and the AI is only asked again on "Regenerate".
 */
export function TpiPlacementDialog({
  member,
  onClose,
  onAddToProject
}: {
  member: TpiStaffMember | null;
  onClose: () => void;
  /** For suggestions that aren't an open slot: opens Add Staff prefilled with this person and project. */
  onAddToProject: (name: string, designation: string, siteName: string) => void;
}) {
  const queryClient = useQueryClient();
  const savedKey = ["tpi-placement", member?.id] as const;

  const { data: savedData, isLoading } = useQuery({
    queryKey: savedKey,
    queryFn: () => api.getSavedTpiPlacement(member?.id ?? ""),
    enabled: Boolean(member),
    staleTime: Infinity,
    refetchOnWindowFocus: false
  });
  const saved = savedData?.saved ?? null;

  const suggestMutation = useMutation({
    mutationFn: () => api.getTpiPlacement(member?.id ?? "", Boolean(saved)),
    onSuccess: (result) => queryClient.setQueryData(savedKey, { saved: result }),
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not get a suggestion")
  });

  const fillMutation = useMutation({
    mutationFn: (slotId: string) => api.fillSubStaffOpenSlot(slotId, member?.name ?? ""),
    onSuccess: async () => {
      toast.success(`${member?.name} assigned to the open position`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["tpi-roster"] }),
        queryClient.invalidateQueries({ queryKey: ["tpi-placement"] }),
        queryClient.invalidateQueries({ queryKey: ["sub-staff-assignments"] }),
        queryClient.invalidateQueries({ queryKey: ["sub-staff-plan"] }),
        queryClient.invalidateQueries({ queryKey: ["sub-staff-options"] }),
        queryClient.invalidateQueries({ queryKey: ["sub-staff-clashes"] })
      ]);
      onClose();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not assign")
  });

  if (!member) return null;

  return (
    <Dialog open={Boolean(member)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="inline-flex items-center gap-2">
            <Sparkles className="h-5 w-5" /> Where can {member.name} go?
          </DialogTitle>
          <DialogDescription>
            {member.designation ? `TPI designation: ${member.designation}. ` : ""}
            {member.projectCount === 0
              ? "Not on any project right now."
              : `Currently on ${member.projectCount} project(s): ${member.assignments
                  .filter((a) => a.status === "ACTIVE")
                  .map((a) => a.siteName)
                  .join(", ")}.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          {!member.designation ? (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              Add this person's designation in the roster first — suggestions are matched by designation.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={saved ? "outline" : "default"}
              className="gap-1.5"
              disabled={!member.designation || suggestMutation.isPending || isLoading}
              onClick={() => suggestMutation.mutate()}
            >
              {suggestMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Finding...
                </>
              ) : saved ? (
                <>
                  <Sparkles className="h-4 w-4" /> Regenerate (uses AI)
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" /> Suggest placement
                </>
              )}
            </Button>
            {saved ? (
              <span className="text-[11px] text-muted-foreground">
                Saved {saved.source === "ai" ? "AI" : "designation-match"} answer from{" "}
                {new Date(saved.savedAt).toLocaleString("en-IN")} — reused, no new AI cost.
              </span>
            ) : null}
          </div>

          {saved?.stale ? (
            <p className="text-xs text-amber-700 dark:text-amber-400 inline-flex items-start gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              Open positions, this person's projects or designation have changed since this was saved — Regenerate
              for an up-to-date answer.
            </p>
          ) : null}

          {saved ? (
            <>
              {saved.summary ? <p className="rounded-xl border border-border/40 bg-secondary/20 p-3 text-xs">{saved.summary}</p> : null}
              {saved.suggestions.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3 text-center">No matching place found right now.</p>
              ) : (
                <div className="space-y-2">
                  {saved.suggestions.map((s, i) => (
                    <div key={`${s.siteName}-${i}`} className="rounded-xl border border-border/40 p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{s.siteName}</span>
                        <span className="text-xs text-muted-foreground">{s.designation}</span>
                        {s.phase ? <Badge variant="outline">{PHASE_LABEL[s.phase] ?? s.phase}</Badge> : null}
                        {s.openSlotAssignmentId ? <Badge variant="secondary">Open position</Badge> : null}
                        {s.rate ? <span className="text-xs text-muted-foreground">₹{money(s.rate)}/month</span> : null}
                      </div>
                      {s.reason ? <p className="text-xs text-muted-foreground">{s.reason}</p> : null}
                      <div>
                        {s.openSlotAssignmentId ? (
                          <Button
                            size="sm"
                            className="gap-1 h-7 text-xs"
                            disabled={fillMutation.isPending}
                            onClick={() => fillMutation.mutate(s.openSlotAssignmentId!)}
                          >
                            <UserCheck className="h-3.5 w-3.5" /> Assign {member.name} here
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-1 h-7 text-xs"
                            onClick={() => onAddToProject(member.name, s.designation, s.siteName)}
                          >
                            <Plus className="h-3.5 w-3.5" /> Add to this project
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
