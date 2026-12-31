import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Copy, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { fmtDateTime } from "@/components/travel/travel-meta";
import { api } from "@/lib/api";
import { deviceName, openDuration, shareUrl, toLocalInput, type DataShareItem } from "@/lib/data-share";
import { ExpiryAndLimit } from "./ExpiryAndLimit";
import { FileRow } from "./FileRow";
import { ShareStateBadge } from "./ShareStateBadge";

/** One link: its address, limits, files and every opening. */
export function ShareDetail({ share, onClose }: { share: DataShareItem; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { data: opens = [] } = useQuery({ queryKey: ["data-share-opens", share.id], queryFn: () => api.getDataShareOpens(share.id) });
  const [expiry, setExpiry] = useState(() => toLocalInput(new Date(share.expiresAt)));
  const [maxOpens, setMaxOpens] = useState(share.maxOpens?.toString() ?? "");
  const [busy, setBusy] = useState(false);
  const url = shareUrl(share.token);
  const gone = share.state === "FILES_DELETED";
  const unfinished = share.state === "UPLOADING";
  const limitsChanged = expiry !== toLocalInput(new Date(share.expiresAt)) || maxOpens !== (share.maxOpens?.toString() ?? "");

  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      await queryClient.invalidateQueries({ queryKey: ["data-shares"] });
      toast.success(done);
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const copy = () =>
    navigator.clipboard.writeText(url).then(
      () => toast.success("Link copied"),
      () => toast.error("Could not copy. Select the link and copy it.")
    );

  const removeFiles = async () => {
    const question = unfinished ? "Delete this unfinished link?" : "Delete the files from the server? The link stops for good; the record of who sent and opened it stays.";
    if (!window.confirm(question)) return;
    if (await run(() => api.deleteDataShareFiles(share.id), unfinished ? "Deleted" : "Files deleted")) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-6 text-left">
            {[share.shareProject.projectNumber, share.shareProject.projectName].filter(Boolean).join(" — ")}
            <ShareStateBadge state={share.state} />
          </DialogTitle>
          <DialogDescription className="text-left">
            {share.shareProject.clientName ? `Client: ${share.shareProject.clientName}. ` : ""}
            Sent by {share.createdBy.name} on {fmtDateTime(share.createdAt)}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 text-sm">
          <p className="whitespace-pre-wrap">{share.description}</p>

          {gone || unfinished ? null : (
            <div className="flex gap-2">
              <Input readOnly aria-label="Link for the client" value={url} onFocus={(e) => e.target.select()} />
              <Button className="shrink-0 gap-1.5" onClick={() => void copy()}>
                <Copy className="h-4 w-4" /> Copy link
              </Button>
            </div>
          )}

          {gone || unfinished ? null : (
            <section className="space-y-3 rounded-xl border border-border/40 p-4">
              <h3 className="font-semibold">Control the link</h3>
              <ExpiryAndLimit expiry={expiry} onExpiry={setExpiry} maxOpens={maxOpens} onMaxOpens={setMaxOpens} disabled={busy} />
              <p className="text-xs text-muted-foreground">
                Opened {share.openCount} time(s) so far. To let the client open it again, enter a number higher than {share.openCount}.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={busy || !limitsChanged || !expiry || maxOpens === "0"}
                  onClick={() => void run(() => api.updateDataShare(share.id, { expiresAt: new Date(expiry).toISOString(), maxOpens: maxOpens ? Number(maxOpens) : null }), "Link updated")}
                >
                  Save changes
                </Button>
                {share.disabledAt ? (
                  <Button size="sm" variant="outline" className="gap-1.5" disabled={busy} onClick={() => void run(() => api.updateDataShare(share.id, { disabled: false }), "Link enabled")}>
                    <RotateCcw className="h-4 w-4" /> Enable link
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5 text-destructive"
                    disabled={busy}
                    onClick={() => void run(() => api.updateDataShare(share.id, { disabled: true }), "Link disabled")}
                  >
                    <Ban className="h-4 w-4" /> Disable link
                  </Button>
                )}
              </div>
            </section>
          )}

          <section>
            <h3 className="mb-2 font-semibold">Opened by the client ({opens.length})</h3>
            {opens.length === 0 ? (
              <p className="text-muted-foreground">Not opened yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border/40">
                <table className="w-full min-w-[560px]">
                  <thead>
                    <tr className="bg-secondary/30 text-xs text-muted-foreground">
                      {["Opened on", "Open for", "Device", "Files viewed", "Files downloaded"].map((h) => (
                        <th key={h} className="p-2.5 text-left font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {opens.map((o) => (
                      <tr key={o.id} className="border-t border-border/20 align-top">
                        <td className="whitespace-nowrap p-2.5">{fmtDateTime(o.openedAt)}</td>
                        <td className="whitespace-nowrap p-2.5">{openDuration(o)}</td>
                        <td className="p-2.5">
                          {deviceName(o.device)}
                          <span className="block text-xs text-muted-foreground">{o.ip}</span>
                        </td>
                        {[o.previews, o.downloads].map((names, i) => (
                          <td key={i} className="break-words p-2.5">
                            {names.length ? [...new Set(names)].join(", ") : "None"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section>
            <h3 className="mb-2 font-semibold">Files ({share.files.length})</h3>
            <ul className="divide-y divide-border/30 rounded-xl border border-border/40">
              {share.files.map((f) => (
                <FileRow
                  key={f.id}
                  name={f.name}
                  size={f.size}
                  allowDownload={f.allowDownload}
                  disabled={busy || gone}
                  onChange={(change) => void run(() => api.updateDataShareFile(f.id, change), "File updated")}
                />
              ))}
            </ul>
          </section>

          {gone ? null : (
            <Button size="sm" variant="ghost" className="gap-1.5 text-destructive" disabled={busy} onClick={() => void removeFiles()}>
              <Trash2 className="h-4 w-4" /> {unfinished ? "Delete unfinished link" : "Delete files from server"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
