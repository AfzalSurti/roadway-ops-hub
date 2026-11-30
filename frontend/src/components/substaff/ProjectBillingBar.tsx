import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { SubStaffAssignment, SubStaffProjectPeriod } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { ProjectPeriodDialog } from "@/components/substaff/ProjectPeriodDialog";
import { invalidateSubStaffViews, mostCommon, toDateInput, toMonthInput } from "@/lib/sub-staff-ui";

/**
 * Sets Last Billed Month / Date for every staff record on one project in one go, and opens the
 * Project Period / EOT editor. Prefilled with what most of the project's staff currently have.
 */
export function ProjectBillingBar({ projectName, rows }: { projectName: string; rows: SubStaffAssignment[] }) {
  const queryClient = useQueryClient();
  const [billMonth, setBillMonth] = useState("");
  const [billDate, setBillDate] = useState("");
  const [prefilledFor, setPrefilledFor] = useState("");
  if (projectName !== prefilledFor) {
    setPrefilledFor(projectName);
    setBillMonth(mostCommon(rows.map((r) => toMonthInput(r.lastBilledMonth))));
    setBillDate(mostCommon(rows.map((r) => toDateInput(r.lastBilledDate))));
  }

  const bulkMutation = useMutation({
    mutationFn: () =>
      api.updateSubStaffProjectPeriod({
        siteName: projectName,
        lastBilledMonth: billMonth ? `${billMonth}-01` : null,
        lastBilledDate: billDate || null
      }),
    onSuccess: async (r) => {
      toast.success(`Last billed month/date updated for ${r.updatedCount} staff record(s) on ${projectName}`);
      await invalidateSubStaffViews(queryClient);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not update")
  });

  const [editingPeriod, setEditingPeriod] = useState<SubStaffProjectPeriod | null>(null);
  const { data: periods = [] } = useQuery({
    queryKey: ["sub-staff-project-periods"],
    queryFn: () => api.getSubStaffProjectPeriods(),
    enabled: Boolean(projectName)
  });
  const projectPeriod = periods.find((p) => p.siteName.trim().toLowerCase() === projectName.trim().toLowerCase());

  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 flex flex-wrap items-end gap-3">
      <div className="text-sm">
        <p className="font-semibold">{projectName}</p>
        <p className="text-[11px] text-muted-foreground">Update billing for all {rows.length} staff record(s) on this project</p>
      </div>
      <label className="text-[11px] text-muted-foreground">
        Last Billed Month
        <input
          type="month"
          value={billMonth}
          onChange={(e) => setBillMonth(e.target.value)}
          className="block mt-0.5 px-2 py-1.5 rounded-lg bg-secondary/50 border border-border/50 text-xs text-foreground"
        />
      </label>
      <label className="text-[11px] text-muted-foreground">
        Last Billed Date
        <input
          type="date"
          value={billDate}
          onChange={(e) => {
            setBillDate(e.target.value);
            if (e.target.value) setBillMonth(e.target.value.slice(0, 7)); // month follows the date
          }}
          className="block mt-0.5 px-2 py-1.5 rounded-lg bg-secondary/50 border border-border/50 text-xs text-foreground"
        />
      </label>
      <Button size="sm" disabled={bulkMutation.isPending || rows.length === 0} onClick={() => bulkMutation.mutate()} className="gap-1.5">
        {bulkMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        Apply to all {rows.length}
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="gap-1.5"
        disabled={!projectPeriod}
        onClick={() => projectPeriod && setEditingPeriod(projectPeriod)}
      >
        <CalendarClock className="h-4 w-4" /> Project Period / EOT
      </Button>
      <p className="basis-full text-[11px] text-muted-foreground">
        The last billed date moves the project's billed months, phase and remaining months, so Planning recalculates
        suggested days from it. Balance MM = Total MM − Used MM — update Used MM per person if it changed too.
      </p>
      <ProjectPeriodDialog period={editingPeriod} onClose={() => setEditingPeriod(null)} />
    </div>
  );
}
