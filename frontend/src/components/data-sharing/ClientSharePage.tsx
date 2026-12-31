import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { Download, Eye, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fmtDateTime } from "@/components/travel/travel-meta";
import { api } from "@/lib/api";
import { formatSize, type DataShareFile } from "@/lib/data-share";
import { previewKind } from "@/lib/file-preview";
import { FilePreview } from "./FilePreview";

type ClientFile = Pick<DataShareFile, "id" | "name" | "size" | "allowDownload">;

/** The files, after the client opened the link. */
function Files({ access }: { access: string }) {
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [shown, setShown] = useState<ClientFile | null>(null);
  // Asked again and again while the page is open: it records how long, and closes the page when the link stops.
  const { data, error, isLoading } = useQuery({ queryKey: ["data-share-seen", access], queryFn: () => api.dataShareSeen(access), refetchInterval: 30000, retry: 2 });

  if (isLoading) return <Busy text="Opening the files..." />;
  if (error || !data) return <p className="text-sm text-destructive">{error instanceof Error ? error.message : "The files cannot be opened."}</p>;

  const download = async (file: ClientFile) => {
    setProgress((p) => ({ ...p, [file.id]: 0 }));
    try {
      const blob = await api.getDataShareFile(access, file.id, "download", (bytes) => setProgress((p) => ({ ...p, [file.id]: bytes })));
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Download failed. Please try again.");
    } finally {
      setProgress(({ [file.id]: _done, ...rest }) => rest);
    }
  };

  return (
    <>
      <ul className="divide-y divide-border/30 rounded-xl border border-border/40">
        {data.files.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-[10rem] flex-1 break-words">
              {f.name}
              <span className="block text-xs text-muted-foreground">{formatSize(f.size)}</span>
            </span>
            {previewKind(f.name) ? (
              <Button size="sm" className="shrink-0 gap-1.5" aria-label={`Preview ${f.name}`} onClick={() => setShown(f)}>
                <Eye className="h-4 w-4" /> Preview
              </Button>
            ) : f.allowDownload ? null : (
              <span className="text-xs text-muted-foreground">Preview not available. Please ask the sender.</span>
            )}
            {f.allowDownload ? (
              <Button size="sm" variant="outline" className="shrink-0 gap-1.5" disabled={f.id in progress} aria-label={`Download ${f.name}`} onClick={() => void download(f)}>
                {f.id in progress ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> {f.size ? Math.floor((progress[f.id] / f.size) * 100) : 100}%
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" /> Download
                  </>
                )}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {shown ? <FilePreview access={access} file={shown} onClose={() => setShown(null)} /> : null}
    </>
  );
}

function Busy({ text }: { text: string }) {
  return (
    <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> {text}
    </p>
  );
}

/** What the client sees from the private link: what was sent and by whom, then the files. No login. */
export default function ClientSharePage() {
  // The secret is after the # so browsers never send it in the page address.
  const token = useLocation().hash.slice(1);
  const storageKey = `data-share:${token}`;
  // Kept for this tab, so refreshing the page is not counted as opening it again.
  const [access, setAccess] = useState(() => sessionStorage.getItem(storageKey));
  const {
    data: share,
    isLoading,
    error
  } = useQuery({
    queryKey: ["data-share-link", token],
    queryFn: () => api.getDataShareLink(token),
    enabled: Boolean(token) && !access,
    retry: false,
    refetchInterval: false,
    refetchOnWindowFocus: false
  });
  const open = useMutation({
    mutationFn: () => api.openDataShareLink(token),
    onSuccess: (result) => {
      sessionStorage.setItem(storageKey, result.access);
      setAccess(result.access);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not open the link")
  });

  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground">
      <div className="mx-auto max-w-2xl space-y-4">
        <header className="flex items-center gap-3">
          <img src="/gdr-logo.png" alt="" className="h-14 w-14 shrink-0 rounded-full bg-white" />
          <div>
            <p className="text-lg font-semibold leading-tight">Geo Designs &amp; Research Pvt. Ltd.</p>
            <h1 className="text-sm text-muted-foreground">Files shared with you</h1>
          </div>
        </header>
        <section className="glass-panel space-y-4 p-5">
          {share ? (
            <>
              <div>
                <h2 className="font-semibold">{[share.projectNumber, share.projectName].filter(Boolean).join(" — ")}</h2>
                {share.clientName ? <p className="text-sm text-muted-foreground">For {share.clientName}</p> : null}
              </div>
              <p className="whitespace-pre-wrap text-sm">{share.description}</p>
              <p className="text-xs text-muted-foreground">
                Sent by {share.senderName} on {fmtDateTime(share.sentAt)}. Available until {fmtDateTime(share.expiresAt)}.
              </p>
            </>
          ) : null}
          {access ? (
            <Files access={access} />
          ) : isLoading ? (
            <Busy text="Loading..." />
          ) : share ? (
            <div className="space-y-2">
              <Button className="gap-1.5" disabled={open.isPending} onClick={() => open.mutate()}>
                {open.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Open {share.fileCount} {share.fileCount === 1 ? "file" : "files"} ({formatSize(share.totalSize)})
              </Button>
              <p className="text-xs text-muted-foreground">
                {share.opensLeft === null ? "" : `This link can be opened ${share.opensLeft} more ${share.opensLeft === 1 ? "time" : "times"}. `}
                The sender can see when the files are opened.
              </p>
            </div>
          ) : (
            <p className="text-sm">{error instanceof Error ? error.message : "This link is not complete. Please open the full link you were sent."}</p>
          )}
        </section>
      </div>
    </main>
  );
}
