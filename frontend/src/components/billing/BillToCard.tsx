import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSaveBillTo } from "@/hooks/useSaveBillTo";
import { billToText } from "@/lib/detailed-bill";
import type { FinancialProjectSummary } from "@/lib/domain";

/** The name and address printed under "To," on every bill of the project. */
export function BillToCard({ project }: { project: FinancialProjectSummary }) {
  /** The text being typed; null = not editing. */
  const [draft, setDraft] = useState<string | null>(null);
  const save = useSaveBillTo(project.id);

  return (
    <div className="rounded-xl border border-border/40 bg-secondary/20 p-3 mb-4 text-sm">
      <div className="flex items-center justify-between gap-2 mb-1">
        <p className="text-xs text-muted-foreground">Bill To — name and address printed on all bills of this project</p>
        {draft === null ? (
          <Button size="sm" variant="outline" className="h-7 gap-1.5" onClick={() => setDraft(billToText(project))}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
        ) : null}
      </div>
      {draft === null ? (
        <p className="font-medium whitespace-pre-line">{billToText(project) || "-"}</p>
      ) : (
        <>
          <textarea
            rows={5}
            maxLength={1000}
            aria-label="Bill To name and address"
            className="w-full px-3 py-2 rounded-xl bg-secondary/50 border border-border/50"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="flex items-center justify-end gap-2 mt-2">
            <p className="text-xs text-muted-foreground mr-auto">Each line prints as typed. Leave blank to use the project's details.</p>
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
