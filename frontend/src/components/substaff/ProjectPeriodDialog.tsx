import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { SubStaffEotAppliesTo, SubStaffProjectPeriod, SubStaffProjectPeriodUpdate } from "@/lib/domain";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PhaseBadge } from "@/components/substaff/SubStaffPlanTable";

type FormState = {
  startDate: string;
  lastBilledDate: string;
  constructionPeriodMonths: string;
  dlpMonths: string;
  eotMonths: string;
  eotAppliesTo: SubStaffEotAppliesTo;
  mmEotConstruction: string;
  mmEotDlp: string;
};

function toDateInput(value: string | null) {
  return value ? value.slice(0, 10) : "";
}

function fromPeriod(period: SubStaffProjectPeriod): FormState {
  return {
    startDate: toDateInput(period.startDate),
    lastBilledDate: toDateInput(period.lastBilledDate),
    constructionPeriodMonths: String(period.constructionPeriodMonths ?? 0),
    dlpMonths: String(period.dlpMonths ?? 0),
    eotMonths: String(period.eotMonths ?? 0),
    eotAppliesTo: period.eotAppliesTo,
    mmEotConstruction: "",
    mmEotDlp: ""
  };
}

/** Same continuous-month convention the server uses: (end - start) in days / 365 x 12. */
function monthsBetween(start: string, end: string) {
  if (!start || !end) return 0;
  const days = (new Date(end).getTime() - new Date(start).getTime()) / 86_400_000;
  return Math.max(0, (days / 365) * 12);
}

/**
 * Edits one project's contract period once, for every staff record on it — Start Date, Last Billed
 * Date, Construction / DLP months and any granted EOT. A Completed project reopens as soon as an EOT
 * (or a corrected period) gives it time left again.
 */
export function ProjectPeriodDialog({
  period,
  onClose
}: {
  period: SubStaffProjectPeriod | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState | null>(null);

  useEffect(() => {
    setForm(period ? fromPeriod(period) : null);
  }, [period]);

  const mutation = useMutation({
    mutationFn: (payload: SubStaffProjectPeriodUpdate) => api.updateSubStaffProjectPeriod(payload),
    onSuccess: async (result) => {
      toast.success(`Updated ${result.updatedCount} staff record(s) on ${period?.siteName}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sub-staff-project-periods"] }),
        queryClient.invalidateQueries({ queryKey: ["sub-staff-plan"] }),
        queryClient.invalidateQueries({ queryKey: ["sub-staff-assignments"] }),
        queryClient.invalidateQueries({ queryKey: ["sub-staff-project-profile"] }),
        queryClient.invalidateQueries({ queryKey: ["sub-staff-profile"] })
      ]);
      onClose();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed to update project period")
  });

  if (!period || !form) return null;

  const set = (patch: Partial<FormState>) => setForm((prev) => (prev ? { ...prev, ...patch } : prev));

  // Live preview of the phase the new values put the project in.
  const cons = Number(form.constructionPeriodMonths) || 0;
  const dlp = Number(form.dlpMonths) || 0;
  const eot = Number(form.eotMonths) || 0;
  const consWindow = cons + (form.eotAppliesTo === "CONSTRUCTION" ? eot : 0);
  const dlpWindow = dlp + (form.eotAppliesTo === "DLP" ? eot : 0);
  const billed = monthsBetween(form.startDate, form.lastBilledDate);
  const previewPhase =
    consWindow + dlpWindow <= 0 || billed < consWindow ? "CONSTRUCTION" : billed < consWindow + dlpWindow ? "DLP" : "COMPLETED";

  const save = () => {
    const original = fromPeriod(period);
    const payload: SubStaffProjectPeriodUpdate = { siteName: period.siteName };
    // Only what was actually changed is sent, so records that legitimately differ aren't flattened.
    if (form.startDate !== original.startDate) payload.startDate = form.startDate || null;
    if (form.lastBilledDate !== original.lastBilledDate) payload.lastBilledDate = form.lastBilledDate || null;
    if (form.constructionPeriodMonths !== original.constructionPeriodMonths) payload.constructionPeriodMonths = cons;
    if (form.dlpMonths !== original.dlpMonths) payload.dlpMonths = dlp;
    if (form.eotMonths !== original.eotMonths) payload.eotMonths = eot;
    if (form.eotAppliesTo !== original.eotAppliesTo) payload.eotAppliesTo = form.eotAppliesTo;
    if (form.mmEotConstruction.trim() !== "") payload.mmEotConstruction = Number(form.mmEotConstruction) || 0;
    if (form.mmEotDlp.trim() !== "") payload.mmEotDlp = Number(form.mmEotDlp) || 0;
    if (Object.keys(payload).length === 1) {
      toast.info("Nothing changed");
      return;
    }
    mutation.mutate(payload);
  };

  const mixedNote = (key: keyof SubStaffProjectPeriod["mixed"]) =>
    period.mixed[key] ? (
      <span className="text-[11px] text-amber-700 dark:text-amber-400">
        Staff records differ here — showing the most common value; changing it sets all of them.
      </span>
    ) : null;

  return (
    <Dialog open={Boolean(period)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Project Period — {period.siteName}</DialogTitle>
          <DialogDescription>
            Applies to all {period.staffCount} staff record(s) on this project at once. Use this to add a granted
            EOT or correct the Construction / DLP period instead of editing each staff record.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Start Date</Label>
            <Input type="date" value={form.startDate} onChange={(e) => set({ startDate: e.target.value })} />
            {mixedNote("startDate")}
          </div>
          <div className="space-y-1.5">
            <Label>Last Billed Date</Label>
            <Input type="date" value={form.lastBilledDate} onChange={(e) => set({ lastBilledDate: e.target.value })} />
            {mixedNote("lastBilledDate")}
          </div>
          <div className="space-y-1.5">
            <Label>Construction Period (months)</Label>
            <Input
              type="number"
              min="0"
              step="0.01"
              value={form.constructionPeriodMonths}
              onChange={(e) => set({ constructionPeriodMonths: e.target.value })}
            />
            {mixedNote("constructionPeriodMonths")}
          </div>
          <div className="space-y-1.5">
            <Label>DLP Period (months)</Label>
            <Input type="number" min="0" step="0.01" value={form.dlpMonths} onChange={(e) => set({ dlpMonths: e.target.value })} />
            {mixedNote("dlpMonths")}
          </div>
          <div className="space-y-1.5">
            <Label>EOT Granted (months)</Label>
            <Input type="number" min="0" step="0.01" value={form.eotMonths} onChange={(e) => set({ eotMonths: e.target.value })} />
            {mixedNote("eotMonths")}
          </div>
          <div className="space-y-1.5">
            <Label>EOT Extends</Label>
            <Select value={form.eotAppliesTo} onValueChange={(v) => set({ eotAppliesTo: v as SubStaffEotAppliesTo })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="CONSTRUCTION">Construction period</SelectItem>
                <SelectItem value="DLP">DLP period</SelectItem>
              </SelectContent>
            </Select>
            {mixedNote("eotAppliesTo")}
          </div>
          <div className="space-y-1.5">
            <Label>EOT MM per staff — Construction (optional)</Label>
            <Input
              type="number"
              min="0"
              step="0.01"
              placeholder="Blank = keep each person's own"
              value={form.mmEotConstruction}
              onChange={(e) => set({ mmEotConstruction: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>EOT MM per staff — DLP (optional)</Label>
            <Input
              type="number"
              min="0"
              step="0.01"
              placeholder="Blank = keep each person's own"
              value={form.mmEotDlp}
              onChange={(e) => set({ mmEotDlp: e.target.value })}
            />
          </div>
          <span className="sm:col-span-2 text-[11px] text-muted-foreground">
            If the EOT also grants every staff member extra man-months, enter them here, split between Construction
            and DLP — it sets EOT MM on all {period.staffCount} record(s) and recalculates their Total MM. Different
            amounts per person can be set in each staff record.
          </span>
        </div>

        <div className="rounded-lg border border-border/40 bg-secondary/20 p-3 text-xs space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Now:</span>
            <PhaseBadge phase={period.currentPhase} />
            <span className="text-muted-foreground">→ after saving:</span>
            <PhaseBadge phase={previewPhase} />
          </div>
          <p className="text-muted-foreground">
            {billed.toFixed(2)} months billed (Start → Last Billed Date) against {consWindow.toFixed(2)} Construction +{" "}
            {dlpWindow.toFixed(2)} DLP months. End Date is recalculated as Start + Construction + DLP + EOT.
          </p>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={mutation.isPending} onClick={save}>
            {mutation.isPending ? "Saving..." : `Save for all ${period.staffCount} record(s)`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
