import { useState } from "react";
import { X } from "lucide-react";
import { formatSize } from "@/lib/data-share";
import { previewKind, splitName } from "@/lib/file-preview";

/** One file of a link, for the sender: its name can be changed, and download allowed. The ending (.pdf) stays. */
export function FileRow({
  name,
  size,
  allowDownload,
  onChange,
  onRemove,
  disabled
}: {
  name: string;
  size: number;
  allowDownload: boolean;
  onChange: (change: { name?: string; allowDownload?: boolean }) => void;
  onRemove?: () => void;
  disabled?: boolean;
}) {
  const [base, extension] = splitName(name);
  const [typed, setTyped] = useState<string | null>(null);
  const finish = () => {
    const next = typed?.trim();
    if (next && next !== base) onChange({ name: next + extension });
    setTyped(null);
  };
  return (
    <li className="px-3 py-1.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="flex min-w-[12rem] flex-1 items-center">
          <input
            aria-label={`Name of ${name}`}
            className="min-w-0 flex-1 rounded-md border border-border/50 bg-secondary/40 px-2 py-1 focus:border-primary focus:outline-none disabled:opacity-60"
            value={typed ?? base}
            maxLength={255 - extension.length}
            disabled={disabled}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={finish}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
          <span className="pl-1 text-muted-foreground">{extension}</span>
        </span>
        <span className="w-16 text-right text-xs text-muted-foreground">{formatSize(size)}</span>
        <label className="flex items-center gap-1.5 text-xs">
          <input type="checkbox" aria-label={`Allow download of ${name}`} checked={allowDownload} disabled={disabled} onChange={(e) => onChange({ allowDownload: e.target.checked })} />
          Allow download
        </label>
        {onRemove ? (
          <button type="button" aria-label={`Remove ${name}`} disabled={disabled} className="p-1 text-muted-foreground hover:text-destructive disabled:opacity-30" onClick={onRemove}>
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      {!previewKind(name) && !allowDownload ? (
        <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">This type cannot be previewed. The client gets it only if you allow download.</p>
      ) : null}
    </li>
  );
}
