import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Plus, Sparkles, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { TpiPlacementSuggestion } from "@/lib/domain";
import { invalidateSubStaffViews } from "@/lib/sub-staff-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value || 0);
}

const PHASE_LABEL: Record<string, string> = { CONSTRUCTION: "Construction", DLP: "DLP", COMPLETED: "Completed" };

/**
 * "Where can this person go next?" — open (TO BE NAME) and vacated (someone Left with MM unused)
 * positions matched to their designation, each fillable in one click. The answer is saved per person:
 * it's shown again at no AI cost, and the AI is only asked again on Regenerate.
 */
export function PlacementSuggestionsPanel({
  queryKey,
  personName,
  fetchSaved,
  fetchNew,
  disabledReason,
  onAddToProject,
  onDeployed
}: {
  queryKey: readonly unknown[];
  personName: string;
  fetchSaved: () => Promise<{ saved: TpiPlacementSuggestion | null }>;
  fetchNew: (regenerate: boolean) => Promise<TpiPlacementSuggestion>;
  /** When set, suggesting is disabled and this explains why (e.g. no designation yet). */
  disabledReason?: string;
  /** For suggestions that aren't a fillable position: open Add Staff prefilled. */
  onAddToProject?: (name: string, designation: string, siteName: string) => void;
  onDeployed?: () => void;
}) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: fetchSaved,
    staleTime: Infinity,
    refetchOnWindowFocus: false
  });
  const saved = data?.saved ?? null;

  const suggestMutation = useMutation({
    mutationFn: () => fetchNew(Boolean(saved)),
    onSuccess: (result) => queryClient.setQueryData(queryKey, { saved: result }),
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not get a suggestion")
  });

  const deployMutation = useMutation({
    mutationFn: (slotId: string) => api.deploySubStaffToSlot(slotId, personName),
    onSuccess: async () => {
      toast.success(`${personName} deployed to the position`);
      await Promise.all([
        invalidateSubStaffViews(queryClient),
        queryClient.invalidateQueries({ queryKey: ["tpi-placement"] }),
        queryClient.invalidateQueries({ queryKey: ["staff-placement"] })
      ]);
      onDeployed?.();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not deploy")
  });

  return (
    <div className="space-y-3 text-sm">
      {disabledReason ? <p className="text-xs text-amber-700 dark:text-amber-400">{disabledReason}</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={saved ? "outline" : "default"}
          className="gap-1.5"
          disabled={Boolean(disabledReason) || suggestMutation.isPending || isLoading}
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
          Open positions or this person's projects have changed since this was saved — Regenerate for an up-to-date
          answer.
        </p>
      ) : null}

      {saved ? (
        <>
          {saved.summary ? <p className="rounded-xl border border-border/40 bg-secondary/20 p-3 text-xs">{saved.summary}</p> : null}
          {saved.suggestions.length === 0 ? (
            <p className="text-xs text-muted-foreground py-3 text-center">No matching position found right now.</p>
          ) : (
            <div className="space-y-2">
              {saved.suggestions.map((s, i) => (
                <div key={`${s.siteName}-${i}`} className="rounded-xl border border-border/40 p-3 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{s.siteName}</span>
                    <span className="text-xs text-muted-foreground">{s.designation}</span>
                    {s.phase ? <Badge variant="outline">{PHASE_LABEL[s.phase] ?? s.phase}</Badge> : null}
                    {s.slotKind === "vacated" ? (
                      <Badge variant="secondary">
                        Vacated by {s.vacatedBy} · {s.balanceMm} MM unused
                      </Badge>
                    ) : s.openSlotAssignmentId ? (
                      <Badge variant="secondary">Open position</Badge>
                    ) : null}
                    {s.rate ? <span className="text-xs text-muted-foreground">₹{money(s.rate)}/month</span> : null}
                  </div>
                  {s.reason ? <p className="text-xs text-muted-foreground">{s.reason}</p> : null}
                  <div>
                    {s.openSlotAssignmentId ? (
                      <Button
                        size="sm"
                        className="gap-1 h-7 text-xs"
                        disabled={deployMutation.isPending}
                        onClick={() => deployMutation.mutate(s.openSlotAssignmentId!)}
                      >
                        <UserCheck className="h-3.5 w-3.5" /> Deploy {personName} here
                      </Button>
                    ) : onAddToProject ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1 h-7 text-xs"
                        onClick={() => onAddToProject(personName, s.designation, s.siteName)}
                      >
                        <Plus className="h-3.5 w-3.5" /> Add to this project
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
