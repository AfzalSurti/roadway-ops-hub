import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { StaffLossReason, StaffLossReport } from "@/lib/domain";
import type { ClientFilter } from "@/lib/staff-outcomes";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

const num = (value: number, digits = 1) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: digits }).format(value || 0);
const rupees = (value: number) => `₹${num(value, 0)}`;
const RED = "text-red-600 dark:text-red-400";
const AMBER = "text-amber-700 dark:text-amber-400";

/**
 * Why man-months will be lost this month and what to do about it: calculated reasons, an action plan
 * from the AI (asked for once, then reused), and every affected post.
 */
export function LossReportDialog({
  open,
  onClose,
  year,
  month,
  monthLabel,
  client,
  clientLabel,
  onOpenProject
}: {
  open: boolean;
  onClose: () => void;
  year: number;
  month: number;
  monthLabel: string;
  client: ClientFilter;
  clientLabel: string;
  onOpenProject: (siteName: string) => void;
}) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState<StaffLossReason | "ALL">("ALL");
  const clientCategory = client === "ALL" ? undefined : client;
  const queryKey = ["staff-loss", year, month, client];

  const { data, isLoading, error } = useQuery({
    queryKey,
    queryFn: () => api.getStaffLossReport(year, month, clientCategory),
    enabled: open,
    refetchInterval: false
  });
  const adviceMutation = useMutation({
    mutationFn: () => api.generateStaffLossAdvice(year, month, clientCategory),
    onSuccess: (advice) =>
      queryClient.setQueryData<StaffLossReport>(queryKey, (current) => (current ? { ...current, advice } : current)),
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not get the AI plan")
  });

  const reasons = data?.reasons.filter((r) => r.mm > 0) ?? [];
  const pending = reasons.find((r) => r.key === "pending")?.amount ?? 0;
  const items = data?.items.filter((i) => reason === "ALL" || i.mainReason === reason) ?? [];
  const reasonByKey = new Map(data?.reasons.map((r) => [r.key, r]));

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="block w-screen max-w-none h-[100dvh] max-h-none overflow-y-auto space-y-5 p-4 sm:p-6 sm:rounded-none">
        <DialogHeader className="pr-10">
          <DialogTitle>Potential loss — reasons and solution</DialogTitle>
          <DialogDescription>
            {clientLabel} · {monthLabel} · loss = man-months (MM) that can't be used before the project period ends. One person
            uses at most 1 MM a month.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-6">
            <Loader2 className="h-4 w-4 animate-spin" /> Working out the reasons...
          </p>
        ) : error || !data ? (
          <p className="text-sm text-destructive p-6">
            Could not load the loss report: {error instanceof Error ? error.message : "please try again"}
          </p>
        ) : data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground p-6 text-center">No potential loss this month.</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border/40 p-4">
                <p className="text-xs text-muted-foreground">Total potential loss</p>
                <p className="text-2xl font-semibold tabular-nums">{rupees(data.totalAmount)}</p>
                <p className="text-xs text-muted-foreground">
                  {num(data.totalMm)} MM on {data.items.length} posts
                </p>
              </div>
              <div className="rounded-xl border border-border/40 p-4">
                <p className="text-xs text-muted-foreground">Real loss, needs action</p>
                <p className={`text-2xl font-semibold tabular-nums ${RED}`}>{rupees(data.totalAmount - pending)}</p>
                <p className="text-xs text-muted-foreground">more people or extra time needed</p>
              </div>
              <div className="rounded-xl border border-border/40 p-4">
                <p className="text-xs text-muted-foreground">Likely only a records delay</p>
                <p className={`text-2xl font-semibold tabular-nums ${AMBER}`}>{rupees(pending)}</p>
                <p className="text-xs text-muted-foreground">goes away when Used MM is updated (estimate)</p>
              </div>
            </div>
            {data.withoutRate.posts ? (
              <p className={`text-xs ${AMBER}`}>
                {data.withoutRate.posts} of these posts have no rate entered, so their {num(data.withoutRate.mm)} MM is not in the
                rupee amounts.
              </p>
            ) : null}

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Why it happens</h3>
              <div className="overflow-x-auto rounded-xl border border-border/40">
                <table className="w-full min-w-[900px] text-sm">
                  <thead className="bg-secondary text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="p-3 text-left font-medium w-56">Reason</th>
                      <th scope="col" className="p-3 text-left font-medium">What it means</th>
                      <th scope="col" className="p-3 text-left font-medium">What to do</th>
                      <th scope="col" className="p-3 text-right font-medium">MM</th>
                      <th scope="col" className="p-3 text-right font-medium w-44">Loss</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reasons.map((r) => (
                      <tr key={r.key} className="border-t border-border/20 align-top">
                        <td className="p-3 font-medium">{r.label}</td>
                        <td className="p-3 text-xs text-muted-foreground">{r.why}</td>
                        <td className="p-3 text-xs">{r.fix}</td>
                        <td className="p-3 text-right tabular-nums">{num(r.mm)}</td>
                        <td className="p-3 text-right tabular-nums">
                          <span className="font-semibold">{rupees(r.amount)}</span>
                          <div className="mt-1.5 h-1.5 rounded-full bg-secondary overflow-hidden">
                            <div
                              className={`h-full ${r.key === "pending" ? "bg-amber-500" : "bg-red-500"}`}
                              style={{ width: `${data.totalAmount ? (r.amount / data.totalAmount) * 100 : 0}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold inline-flex items-center gap-2">
                    <Sparkles className="h-4 w-4" /> AI action plan
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {data.advice
                      ? `Saved ${new Date(data.advice.savedAt).toLocaleString("en-IN")} — opening it again costs nothing.`
                      : "Asks the AI once for a plan based on the reasons on this page, then saves it."}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={data.advice ? "outline" : "default"}
                  className="gap-1.5"
                  disabled={adviceMutation.isPending}
                  onClick={() => adviceMutation.mutate()}
                >
                  {adviceMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {adviceMutation.isPending ? "Thinking..." : data.advice ? "Regenerate (uses AI)" : "Get AI solution"}
                </Button>
              </div>
              {data.advice?.stale ? (
                <p className={`text-xs ${AMBER}`}>The loss figures have changed since this plan was made. Regenerate for an updated one.</p>
              ) : null}
              {data.advice ? (
                <>
                  <p className="text-sm">{data.advice.summary}</p>
                  <ol className="space-y-3">
                    {data.advice.actions.map((action, i) => (
                      <li key={`${i}-${action.title}`} className="flex gap-3 text-sm">
                        <span className="font-semibold tabular-nums">{i + 1}.</span>
                        <div className="space-y-1">
                          <p className="font-medium">{action.title}</p>
                          <p className="text-muted-foreground">{action.detail}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {action.sites.map((site) => (
                              <button
                                key={site}
                                type="button"
                                className="rounded-md border border-border/50 px-2 py-0.5 text-xs hover:bg-secondary"
                                onClick={() => onOpenProject(site)}
                              >
                                {site}
                              </button>
                            ))}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                  <p className="text-[11px] text-muted-foreground">AI can make mistakes. The amounts on this page are calculated, not from the AI.</p>
                </>
              ) : null}
            </section>

            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold">Posts losing MM ({items.length})</h3>
                <select
                  aria-label="Filter by main reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value as StaffLossReason | "ALL")}
                  className="rounded-lg border border-border/50 bg-background px-3 py-1.5 text-sm"
                >
                  <option value="ALL">All reasons</option>
                  {data.reasons
                    .filter((r) => r.posts > 0)
                    .map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.label} ({r.posts})
                      </option>
                    ))}
                </select>
              </div>
              <div className="overflow-auto max-h-[70vh] rounded-xl border border-border/40">
                <table className="w-full min-w-[1000px] text-sm">
                  <thead className="sticky top-0 z-10 bg-secondary text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="p-3 text-left font-medium">Project</th>
                      <th scope="col" className="p-3 text-left font-medium">Post</th>
                      <th scope="col" className="p-3 text-left font-medium">Person</th>
                      <th scope="col" className="p-3 text-left font-medium">Main reason</th>
                      <th scope="col" className="p-3 text-right font-medium">Months Left</th>
                      <th scope="col" className="p-3 text-right font-medium">Loss MM</th>
                      <th scope="col" className="p-3 text-right font-medium">Loss</th>
                      <th scope="col" className="p-3 text-left font-medium">Free person who can help</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i) => (
                      <tr key={i.id} className="border-t border-border/20 hover:bg-secondary/20">
                        <td className="p-3">
                          <button
                            type="button"
                            className="font-medium text-left underline underline-offset-2 hover:text-primary"
                            onClick={() => onOpenProject(i.siteName)}
                          >
                            {i.siteName || "—"}
                          </button>
                        </td>
                        <td className="p-3 text-xs">{i.designation || "—"}</td>
                        <td className="p-3">{i.staffName}</td>
                        <td className={`p-3 text-xs font-medium ${i.mainReason === "pending" ? AMBER : RED}`}>
                          {reasonByKey.get(i.mainReason)?.label}
                        </td>
                        <td className="p-3 text-right tabular-nums">{num(i.monthsLeft)}</td>
                        <td className="p-3 text-right tabular-nums">{num(i.lossMm, 2)}</td>
                        <td className="p-3 text-right tabular-nums font-medium">{i.rate ? rupees(i.lossAmount) : "No rate"}</td>
                        <td className="p-3 text-xs">{i.suggestedPerson ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
