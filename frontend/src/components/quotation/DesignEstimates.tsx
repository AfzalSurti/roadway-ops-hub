import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, FileText, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DesignEstimateDialog } from "@/components/quotation/DesignEstimateDialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { DesignEstimateItem } from "@/lib/design-estimate";
import { formatDay, formatRs } from "@/lib/quotation";

/** Detailed Design estimates: project details and rates → the fee; each one becomes a quotation. */
export function DesignEstimates({ readOnly = false, onMakeQuotation }: { readOnly?: boolean; onMakeQuotation: (estimate: DesignEstimateItem) => void }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<{ estimate: DesignEstimateItem | null } | null>(null);
  const { data: items = [], isLoading, error } = useQuery({ queryKey: ["design-estimates"], queryFn: () => api.getDesignEstimates() });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteDesignEstimate(id),
    onSuccess: () => {
      toast.success("Estimate deleted");
      void queryClient.invalidateQueries({ queryKey: ["design-estimates"] });
    },
    onError: (e) => toast.error(e.message)
  });

  return (
    <div className="space-y-3">
      {!readOnly ? (
        <div className="flex justify-end">
          <Button className="gap-2" onClick={() => setOpen({ estimate: null })}>
            <Plus className="h-4 w-4" /> New Estimate
          </Button>
        </div>
      ) : null}
      <div className="glass-panel overflow-x-auto">
        <table className="w-full min-w-[980px] text-sm">
          <thead>
            <tr className="border-b border-border/50 text-left text-muted-foreground">
              <th className="p-3 font-medium">Name of Work</th>
              <th className="p-3 font-medium">Client</th>
              <th className="p-3 text-right font-medium">Length (km)</th>
              <th className="p-3 text-right font-medium">Estimate (₹)</th>
              <th className="p-3 text-right font-medium">Fee to Quote (₹)</th>
              <th className="p-3 font-medium">Quotation</th>
              <th className="p-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((e) => (
              <tr key={e.id} className="border-b border-border/30 align-top">
                <td className="max-w-[360px] p-3">
                  <p className="line-clamp-3" title={e.nameOfWork}>{e.nameOfWork}</p>
                  <p className="text-xs text-muted-foreground">Updated {formatDay(e.updatedAt)}</p>
                </td>
                <td className="p-3">{e.partyName || "—"}</td>
                <td className="p-3 text-right tabular-nums">{formatRs(e.lengthKm)}</td>
                <td className="p-3 text-right tabular-nums">{formatRs(e.estimatedAmount)}</td>
                <td className="p-3 text-right font-medium tabular-nums">{formatRs(e.quotedFee)}</td>
                <td className="p-3">
                  {e.quotation ? (
                    <>
                      <p className="font-medium">{e.quotation.quotationNo}</p>
                      <p className="text-xs text-muted-foreground">{formatDay(e.quotation.quotationDate)} · ₹{formatRs(e.quotation.amount)}</p>
                    </>
                  ) : (
                    <span className="text-muted-foreground">Not made yet</span>
                  )}
                </td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="outline" className="gap-1" onClick={() => setOpen({ estimate: e })}>
                      {readOnly ? <Eye className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />} {readOnly ? "View" : "Open"}
                    </Button>
                    {!readOnly && !e.quotation ? (
                      <Button size="sm" className="gap-1" onClick={() => onMakeQuotation(e)}>
                        <FileText className="h-3.5 w-3.5" /> Make Quotation
                      </Button>
                    ) : null}
                    {!readOnly ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        aria-label="Delete estimate"
                        disabled={remove.isPending}
                        onClick={() => window.confirm(`Delete this estimate?${e.quotation ? " Its quotation stays." : ""}`) && remove.mutate(e.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-10 text-center text-muted-foreground">
                  {isLoading ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : error ? error.message : "No estimates yet. Click New Estimate to enter a project."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {open ? <DesignEstimateDialog estimate={open.estimate} readOnly={readOnly} onClose={() => setOpen(null)} onMakeQuotation={onMakeQuotation} /> : null}
    </div>
  );
}
