import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { SubStaffClashSolution, SubStaffClientCategory } from "@/lib/domain";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertTriangle, Loader2, Sparkles, UserCheck } from "lucide-react";
import { PlacementSuggestionsPanel } from "@/components/substaff/PlacementSuggestionsPanel";
import { toast } from "sonner";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const CLIENT_NAME: Record<SubStaffClientCategory, string> = { MORTH: "MORTH", NHAI: "NHAI", NH_DIVISION: "NH Division", OTHER: "Other" };

type EditableAllocation = SubStaffClashSolution["allocations"][number];

/**
 * AI suggestion for one staff member's clash (2+ projects competing for their time). Every answer is
 * saved per person per month on the server: reopening this popup, switching back to a month, or
 * refreshing the page shows the saved answer with no new AI call. The AI is only asked again when
 * "Regenerate" is clicked. The result is fully editable before applying, and what's applied is saved
 * as that month's solution.
 */
export function ClashSolutionDialog({
  staffName,
  onClose,
  initialYear,
  initialMonth,
  clientCategory
}: {
  staffName: string | null;
  onClose: () => void;
  /** Only this client type's sites are split (NHAI and MORTH each have their own 30 days). */
  clientCategory?: SubStaffClientCategory;
  /** The month being planned on the page — the popup opens on it instead of always "today". */
  initialYear?: number;
  initialMonth?: number;
}) {
  const queryClient = useQueryClient();
  const now = new Date();
  const [year, setYear] = useState(initialYear ?? now.getFullYear());
  const [month, setMonth] = useState(initialMonth ?? now.getMonth() + 1);
  const [explanation, setExplanation] = useState("");
  const [allocations, setAllocations] = useState<EditableAllocation[]>([]);
  const yearOptions = Array.from({ length: 6 }, (_, i) => now.getFullYear() - 1 + i);

  // Open on the month being planned each time the popup opens.
  useEffect(() => {
    if (staffName) {
      if (initialYear) setYear(initialYear);
      if (initialMonth) setMonth(initialMonth);
    }
  }, [staffName, initialYear, initialMonth]);

  const savedKey = ["sub-staff-clash-solution", staffName, year, month, clientCategory ?? "ALL"] as const;
  const { data: savedData, isLoading: loadingSaved } = useQuery({
    queryKey: savedKey,
    queryFn: () => api.getSavedSubStaffClashSolution(staffName ?? "", year, month, clientCategory),
    enabled: Boolean(staffName),
    // Reading the saved copy is free, but there's no need to refetch it on every tab refocus either.
    staleTime: Infinity,
    refetchOnWindowFocus: false
  });
  const saved = savedData?.saved ?? null;

  // Load the saved answer (or clear the form) whenever the person or month changes.
  useEffect(() => {
    setExplanation(saved?.explanation ?? "");
    setAllocations(saved?.allocations ?? []);
  }, [saved]);

  const solutionMutation = useMutation({
    mutationFn: () => api.getSubStaffClashSolution(staffName ?? "", year, month, Boolean(saved), clientCategory),
    onSuccess: (result) => {
      queryClient.setQueryData(savedKey, { saved: result });
      toast.success(result.fromCache ? "Loaded the saved AI answer" : "New AI suggestion saved for this month");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not get an AI suggestion")
  });

  const applyMutation = useMutation({
    mutationFn: () =>
      api.applySubStaffClashSolution({ staffName: staffName ?? "", clientCategory, year, month, explanation, allocations }),
    onSuccess: async () => {
      toast.success("Applied — planned days updated and confirmed for this month");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sub-staff-clash-solution", staffName] }),
        queryClient.invalidateQueries({ queryKey: ["sub-staff-plan", year, month] }),
        queryClient.invalidateQueries({ queryKey: ["sub-staff-project-profile"] }),
        queryClient.invalidateQueries({ queryKey: ["sub-staff-profile"] })
      ]);
      onClose();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not apply the plan")
  });

  const totalDays = allocations.reduce((s, a) => s + (a.constructionDays || 0) + (a.dlpDays || 0), 0);
  // Nothing to split (no MM left anywhere / projects over): suggest where they can go instead.
  const freeForDeployment = Boolean(saved && (saved.freeForDeployment || saved.allocations.every((a) => !a.constructionDays && !a.dlpDays)));

  function updateAllocation(assignmentId: string, field: "constructionDays" | "dlpDays", value: number) {
    setAllocations((prev) => prev.map((a) => (a.assignmentId === assignmentId ? { ...a, [field]: value } : a)));
  }

  return (
    <Dialog open={Boolean(staffName)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="inline-flex items-center gap-2">
            <Sparkles className="h-5 w-5" />
            AI suggestion for {staffName}
            {clientCategory ? ` — ${CLIENT_NAME[clientCategory]} sites` : ""}
          </DialogTitle>
          <DialogDescription>
            Proposes how to split this person's days across their competing projects for one month. Each answer
            is saved for that month and shown again next time at no extra AI cost — the AI is only asked again
            when you click Regenerate.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTH_NAMES.map((name, i) => (
                  <SelectItem key={name} value={String(i + 1)}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
              <SelectTrigger className="w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {yearOptions.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              size="sm"
              variant={saved ? "outline" : "default"}
              className="gap-1.5"
              disabled={solutionMutation.isPending || loadingSaved}
              onClick={() => solutionMutation.mutate()}
            >
              {solutionMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Asking AI…
                </>
              ) : saved ? (
                <>
                  <Sparkles className="h-4 w-4" /> Regenerate (uses AI)
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" /> Get AI Suggestion
                </>
              )}
            </Button>
          </div>

          {loadingSaved ? (
            <p className="text-xs text-muted-foreground inline-flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking for a saved answer…
            </p>
          ) : saved ? (
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground">
                {saved.edited ? "Your applied version" : "Saved AI answer"} from{" "}
                {new Date(saved.savedAt).toLocaleString("en-IN")} — reused, no new AI cost.
              </p>
              {saved.stale ? (
                <p className="text-xs text-amber-700 dark:text-amber-400 inline-flex items-start gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  This person's projects, balances or periods have changed since this was saved — Regenerate if you
                  want the AI to take the new numbers into account.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No saved suggestion for this month yet.</p>
          )}

          {allocations.length > 0 ? (
            <>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">
                  Rationale (edit freely, or write your own)
                </label>
                <textarea
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  rows={4}
                  className="w-full px-3 py-2 rounded-xl bg-secondary/50 border border-border/50 text-sm"
                />
              </div>

              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">Proposed days for {MONTH_NAMES[month - 1]} {year}</p>
                <Badge variant={totalDays > 30 ? "destructive" : "secondary"}>{totalDays.toFixed(1)} / 30 days</Badge>
              </div>
              <div className="overflow-x-auto rounded-xl border border-border/40">
                <table className="w-full text-xs min-w-[480px]">
                  <thead>
                    <tr className="bg-secondary/30 text-muted-foreground">
                      <th className="p-2 text-left font-medium">Project</th>
                      <th className="p-2 text-left font-medium">Designation</th>
                      <th className="p-2 text-right font-medium">Construction Days</th>
                      <th className="p-2 text-right font-medium">DLP Days</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allocations.map((a) => (
                      <tr key={a.assignmentId} className="border-t border-border/20">
                        <td className="p-2">{a.siteName}</td>
                        <td className="p-2">{a.designation || "—"}</td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            min="0"
                            max="31"
                            step="0.5"
                            value={a.constructionDays}
                            onChange={(e) =>
                              updateAllocation(a.assignmentId, "constructionDays", Number(e.target.value) || 0)
                            }
                            className="w-20 text-right px-2 py-1 rounded-lg bg-secondary/50 border border-border/50"
                          />
                        </td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            min="0"
                            max="31"
                            step="0.5"
                            value={a.dlpDays}
                            onChange={(e) => updateAllocation(a.assignmentId, "dlpDays", Number(e.target.value) || 0)}
                            className="w-20 text-right px-2 py-1 rounded-lg bg-secondary/50 border border-border/50"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Days are only kept for each project's current phase (Construction or DLP) when applied.
              </p>
            </>
          ) : null}

          {freeForDeployment && staffName ? (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-3 space-y-2">
              <p className="text-sm font-semibold inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                <UserCheck className="h-4 w-4" /> Free for deployment — other sites needing this designation
              </p>
              <PlacementSuggestionsPanel
                queryKey={["staff-placement", staffName.trim().toLowerCase()]}
                personName={staffName}
                fetchSaved={() => api.getSavedStaffPlacement(staffName)}
                fetchNew={(regenerate) => api.getStaffPlacement(staffName, regenerate)}
                onDeployed={onClose}
              />
            </div>
          ) : null}
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button
            type="button"
            disabled={allocations.length === 0 || totalDays > 30 || applyMutation.isPending}
            title={totalDays > 30 ? "Total is over 30 days — reduce it before applying" : undefined}
            onClick={() => applyMutation.mutate()}
          >
            {applyMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-1" /> Applying…
              </>
            ) : (
              "Apply this plan"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
