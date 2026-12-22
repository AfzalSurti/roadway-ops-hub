import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSaveBillDetails } from "@/hooks/useSaveBillDetails";
import { billGstNumber, billToText } from "@/lib/detailed-bill";
import type { FinancialProjectSummary } from "@/lib/domain";

const inputClass = "w-full px-3 py-2 rounded-xl bg-secondary/50 border border-border/50";

/** The name and address under "To," and our GST No., printed on every bill of the project. */
export function BillToCard({ project }: { project: FinancialProjectSummary }) {
  /** What is being typed; null = not editing. */
  const [draft, setDraft] = useState<{ billTo: string; gstNumber: string } | null>(null);
  const save = useSaveBillDetails(project.id);

  return (
    <div className="rounded-xl border border-border/40 bg-secondary/20 p-3 mb-4 text-sm">
      <div className="flex items-center justify-between gap-2 mb-1">
        <p className="text-xs text-muted-foreground">Printed on all bills of this project</p>
        {draft === null ? (
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1.5"
            onClick={() => setDraft({ billTo: billToText(project), gstNumber: billGstNumber(project) })}
          >
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
        ) : null}
      </div>
      {draft === null ? (
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_16rem] gap-3">
          <div>
            <p className="text-xs text-muted-foreground">Bill To</p>
            <p className="font-medium whitespace-pre-line">{billToText(project) || "-"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Our GST No.</p>
            <p className="font-medium">{billGstNumber(project) || "-"}</p>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_16rem] gap-3">
            <label className="text-xs text-muted-foreground space-y-1">
              <span>Bill To — each line prints as typed</span>
              <textarea
                rows={5}
                maxLength={1000}
                className={`${inputClass} text-sm text-foreground`}
                value={draft.billTo}
                onChange={(e) => setDraft({ ...draft, billTo: e.target.value })}
              />
            </label>
            <label className="text-xs text-muted-foreground space-y-1">
              <span>Our GST No. (for this site's state)</span>
              <input
                maxLength={30}
                className={`${inputClass} text-sm text-foreground`}
                value={draft.gstNumber}
                onChange={(e) => setDraft({ ...draft, gstNumber: e.target.value })}
              />
            </label>
          </div>
          <div className="flex items-center justify-end gap-2 mt-2">
            <p className="text-xs text-muted-foreground mr-auto">Leave a box blank to use the project's details.</p>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button size="sm" disabled={save.isPending} onClick={() => save.mutate(draft, { onSuccess: () => setDraft(null) })}>
              {save.isPending ? "Saving..." : "Save"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
