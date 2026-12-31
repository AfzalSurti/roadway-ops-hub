import { STATE_LABEL, type DataShareState } from "@/lib/data-share";

const STATE_CLASS: Record<DataShareState, string> = {
  ACTIVE: "border-emerald-500/40 bg-emerald-500/10 text-emerald-500",
  UPLOADING: "border-warning/40 bg-warning/10 text-warning",
  DISABLED: "border-destructive/40 bg-destructive/10 text-destructive",
  EXPIRED: "border-border bg-secondary/50 text-muted-foreground",
  LIMIT_REACHED: "border-warning/40 bg-warning/10 text-warning",
  FILES_DELETED: "border-border bg-secondary/50 text-muted-foreground"
};

export function ShareStateBadge({ state }: { state: DataShareState }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATE_CLASS[state]}`}>{STATE_LABEL[state]}</span>;
}
