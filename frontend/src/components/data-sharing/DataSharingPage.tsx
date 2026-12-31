import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Search, Share2 } from "lucide-react";
import { PageWrapper } from "@/components/PageWrapper";
import { Button } from "@/components/ui/button";
import { ROLE_LABEL, fmtDateTime } from "@/components/travel/travel-meta";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { STATE_LABEL, formatSize, type DataShareState } from "@/lib/data-share";
import type { Role } from "@/lib/domain";
import { ShareDetail } from "./ShareDetail";
import { ShareForm } from "./ShareForm";
import { ShareStateBadge } from "./ShareStateBadge";

/** Data Sharing: an employee or coordinator sees the links they made, the Data Sharing admin every link. */
export default function DataSharingPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "DATA_SHARING";
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [state, setState] = useState<DataShareState | "">("");

  const { data: shares = [], isLoading, error } = useQuery({ queryKey: ["data-shares"], queryFn: () => api.getDataShares() });
  const selected = shares.find((s) => s.id === openId);
  const count = (s: DataShareState) => shares.filter((x) => x.state === s).length;
  const kept = shares.filter((s) => s.state !== "FILES_DELETED").reduce((sum, s) => sum + s.files.reduce((n, f) => n + f.received, 0), 0);

  const cards = [
    { label: "Total Links", value: shares.length },
    { label: "Active Links", value: count("ACTIVE") },
    { label: "Times Opened", value: shares.reduce((sum, s) => sum + s.openCount, 0) },
    isAdmin ? { label: "Space Used on Server", value: formatSize(kept) } : { label: "Expired / Limit Reached", value: count("EXPIRED") + count("LIMIT_REACHED") }
  ];

  const q = search.trim().toLowerCase();
  const shown = shares.filter(
    (s) =>
      (!state || s.state === state) &&
      (!q ||
        [s.shareProject.projectNumber, s.shareProject.projectName, s.shareProject.clientName, s.description, s.createdBy.name, ...s.files.map((f) => f.name)].some((v) =>
          v.toLowerCase().includes(q)
        ))
  );
  const headings = ["Project", ...(isAdmin ? ["Sent by"] : []), "Description", "Files", "Opened", "Last opened", "Expires", "Status"];

  return (
    <PageWrapper>
      <div className="page-header flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title inline-flex items-center gap-2">
            <Share2 className="h-6 w-6" /> Data Sharing
          </h1>
          <p className="page-subtitle">
            {isAdmin ? "Every link sent to clients: who sent it, what is in it, and when it was opened." : "Send data to clients by a private link, and see when it is opened."}
          </p>
        </div>
        {isAdmin ? null : (
          <Button className="gap-1.5" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> Send Data
          </Button>
        )}
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="kpi-card">
            <p className="text-3xl font-bold">{card.value}</p>
            <p className="mt-1 text-sm text-muted-foreground">{card.label}</p>
          </div>
        ))}
      </div>

      <div className="glass-panel p-4">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              aria-label="Search links"
              className="w-full rounded-xl border border-border/50 bg-secondary/50 py-2.5 pl-9 pr-3 text-sm"
              placeholder={isAdmin ? "Search project, client, person or file..." : "Search project, client or file..."}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select aria-label="Status" className="rounded-xl border border-border/50 bg-secondary/50 px-4 py-2.5 text-sm" value={state} onChange={(e) => setState(e.target.value as DataShareState | "")}>
            <option value="">All statuses</option>
            {(Object.keys(STATE_LABEL) as DataShareState[]).map((s) => (
              <option key={s} value={s}>
                {STATE_LABEL[s]}
              </option>
            ))}
          </select>
        </div>

        {isLoading ? (
          <p className="inline-flex items-center gap-2 p-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading links...
          </p>
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {error instanceof Error ? error.message : shares.length ? "No links match." : isAdmin ? "No links have been sent yet." : "No links yet. Click Send Data to make one."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full min-w-[950px] text-sm">
              <thead>
                <tr className="bg-secondary/30 text-xs text-muted-foreground">
                  {headings.map((h) => (
                    <th key={h} className="p-3 text-left font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.id} className="cursor-pointer border-t border-border/20 hover:bg-secondary/20" onClick={() => setOpenId(s.id)}>
                    <td className="max-w-[260px] p-3">
                      <button type="button" className="font-medium text-primary hover:underline">
                        {s.shareProject.projectNumber || "Open"}
                      </button>
                      <span className="line-clamp-2 text-xs text-muted-foreground">{[s.shareProject.projectName, s.shareProject.clientName].filter(Boolean).join(" · ")}</span>
                    </td>
                    {isAdmin ? (
                      <td className="p-3">
                        {s.createdBy.name}
                        <span className="block text-xs text-muted-foreground">{ROLE_LABEL[s.createdBy.role as Role] ?? ""}</span>
                      </td>
                    ) : null}
                    <td className="max-w-[260px] p-3">
                      <span className="line-clamp-2">{s.description}</span>
                    </td>
                    <td className="whitespace-nowrap p-3">
                      {s.files.length}
                      <span className="block text-xs text-muted-foreground">{formatSize(s.files.reduce((sum, f) => sum + f.size, 0))}</span>
                    </td>
                    <td className="whitespace-nowrap p-3">
                      {s.openCount} of {s.maxOpens ?? "no limit"}
                    </td>
                    <td className="whitespace-nowrap p-3 text-xs">{fmtDateTime(s.lastOpenedAt)}</td>
                    <td className="whitespace-nowrap p-3 text-xs">{fmtDateTime(s.expiresAt)}</td>
                    <td className="p-3">
                      <ShareStateBadge state={s.state} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {creating ? (
        <ShareForm
          onClose={() => {
            setCreating(false);
            void queryClient.invalidateQueries({ queryKey: ["data-shares"] });
          }}
          onSent={async (share) => {
            await queryClient.invalidateQueries({ queryKey: ["data-shares"] });
            setCreating(false);
            // Opens the new link, ready to copy.
            setOpenId(share.id);
          }}
        />
      ) : null}
      {selected ? <ShareDetail key={selected.id} share={selected} onClose={() => setOpenId(null)} /> : null}
    </PageWrapper>
  );
}
