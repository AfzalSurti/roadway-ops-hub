import { Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import type { TpiStaffMember } from "@/lib/domain";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { PlacementSuggestionsPanel } from "@/components/substaff/PlacementSuggestionsPanel";

/** Where a roster person could be placed, matched by designation (see PlacementSuggestionsPanel). */
export function TpiPlacementDialog({
  member,
  onClose,
  onAddToProject
}: {
  member: TpiStaffMember | null;
  onClose: () => void;
  /** For suggestions that aren't a fillable position: opens Add Staff prefilled with this person and project. */
  onAddToProject: (name: string, designation: string, siteName: string) => void;
}) {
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

        <PlacementSuggestionsPanel
          queryKey={["tpi-placement", member.id]}
          personName={member.name}
          fetchSaved={() => api.getSavedTpiPlacement(member.id)}
          fetchNew={(regenerate) => api.getTpiPlacement(member.id, regenerate)}
          disabledReason={
            member.designation ? undefined : "Add this person's designation in the roster first — suggestions are matched by designation."
          }
          onAddToProject={onAddToProject}
          onDeployed={onClose}
        />

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
