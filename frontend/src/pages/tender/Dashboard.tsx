import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useUrlTab } from "@/hooks/useUrlTab";
import { PageWrapper } from "@/components/PageWrapper";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LocationCombobox } from "@/components/LocationCombobox";
import { CreatableSelect } from "@/components/CreatableSelect";
import { ExportButtons } from "@/components/ExportButtons";
import { api } from "@/lib/api";
import { openAttachment, registerAttachmentViewer } from "@/lib/attachments";
import type { TenderBidItem, TenderBidStatus, PreContractActivityItem, ContractActivityItem, SecurityDepositType } from "@/lib/domain";
import { WORK_CATEGORY_OPTIONS, CLIENT_OPTIONS, SECURITY_DEPOSIT_TYPE_OPTIONS, EMD_TYPE_OPTIONS } from "@/lib/domain";
import { downloadTableExcel, downloadTablePdf, type TableExportColumn } from "@/lib/table-export";
import { DEFAULT_BIDDER_OPTIONS, rememberOption, TENDER_OPTION_STORAGE_KEYS } from "@/lib/tender-options";
import { ALL_LOCATIONS } from "@/constants/locationOptions";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Eye, FileText, Gavel, Loader2, Pencil, Plus, RefreshCcw, Search, Trash2, X,
  Paperclip, Cog, ClipboardList,
} from "lucide-react";
import { toast } from "sonner";

function formatCurrency(value: number) {
  if (!value) return "—";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-IN");
}

function calcAboveBelowPercent(ecv: number, bidAmount: number) {
  if (!ecv || ecv <= 0) return 0;
  return Number((((bidAmount - ecv) / ecv) * 100).toFixed(2));
}

function formatAboveBelow(value?: number | null) {
  if (value == null || Number.isNaN(Number(value))) return "—";
  return `${Number(value).toFixed(2)}%`;
}

const TENDER_BID_EXPORT_COLUMNS: TableExportColumn<TenderBidItem>[] = [
  { header: "Sr", value: (b) => b.srNo },
  { header: "Name of Work", value: (b) => b.nameOfWork },
  { header: "Bidder", value: (b) => b.nameOfBidder },
  { header: "Bid Inviting Authority", value: (b) => b.bidInvitingAuthority },
  { header: "Tender ID", value: (b) => b.tenderId },
  { header: "Length (Km)", value: (b) => b.projectLengthKm },
  { header: "W.C.", value: (b) => b.workCategory },
  { header: "Client", value: (b) => b.client },
  { header: "State", value: (b) => b.state },
  { header: "EMD Type", value: (b) => b.emdType },
  { header: "EMD Amt", value: (b) => b.emd },
  { header: "Tender Fees", value: (b) => b.tenderFees },
  { header: "Infracon Fees", value: (b) => b.infraconFees },
  { header: "ECV", value: (b) => b.ecv },
  { header: "Bid Amount", value: (b) => b.bidAmount },
  { header: "Above / Below %", value: (b) => formatAboveBelow(b.aboveBelowPercent) },
  { header: "Status", value: (b) => (b.status === "ALLOTTED" ? "Allotted" : "Not Allotted") },
];

function exportTenderBids(rows: TenderBidItem[], label: string) {
  const filename = `${label}-${new Date().toISOString().slice(0, 10)}`;
  return {
    excel: () =>
      downloadTableExcel({
        filename,
        sheetName: label,
        title: `Tender — ${label} (filtered)`,
        columns: TENDER_BID_EXPORT_COLUMNS,
        rows,
      }),
    pdf: () =>
      downloadTablePdf({
        filename,
        title: `Tender — ${label}`,
        subtitle: "Filtered rows",
        columns: TENDER_BID_EXPORT_COLUMNS,
        rows,
        landscape: true,
      }),
  };
}

function DetailField({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="rounded-xl border border-border/40 bg-secondary/20 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-0.5 break-words text-sm">{value?.trim() ? value : "—"}</p>
    </div>
  );
}

function AttachmentViewer() {
  const [url, setUrl] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => registerAttachmentViewer((next) => {
    setUrl(next);
  }), []);

  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;

    async function load() {
      setLoadError(null);
      setMimeType("");
      setObjectUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      if (!url) return;

      setLoading(true);
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) {
          throw new Error(
            response.status === 404
              ? "File not found — re-upload the PDF (max 5 MB)"
              : "Attachment could not be opened"
          );
        }
        const blob = await response.blob();
        if (cancelled) return;
        const type = blob.type || response.headers.get("content-type") || "";
        // Ensure PDFs get a proper MIME so the browser viewer can render them
        const typed =
          type.includes("pdf") || url.toLowerCase().includes(".pdf")
            ? new Blob([blob], { type: "application/pdf" })
            : blob;
        created = URL.createObjectURL(typed);
        setMimeType(typed.type);
        setObjectUrl(created);
      } catch (e) {
        if (!cancelled) {
          setLoadError(e instanceof Error ? e.message : "Attachment could not be opened");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [url]);

  const isImage = mimeType.startsWith("image/");

  return (
    <Dialog open={Boolean(url)} onOpenChange={(open) => { if (!open) setUrl(null); }}>
      <DialogContent className="max-w-5xl w-[95vw] h-[85vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-4 py-3 border-b border-border/50 shrink-0">
          <DialogTitle className="text-base">Attachment</DialogTitle>
        </DialogHeader>
        <div className="relative flex-1 min-h-0 bg-secondary/20">
          {loading ? (
            <div className="h-full flex items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" /> Opening PDF…
            </div>
          ) : loadError ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-sm text-destructive px-6 text-center">
              <p>{loadError}</p>
              <p className="text-muted-foreground text-xs">Upload a PDF up to 5 MB, then click View again.</p>
            </div>
          ) : objectUrl && isImage ? (
            <div className="h-full overflow-auto flex items-center justify-center p-4">
              <img src={objectUrl} alt="Attachment" className="max-w-full max-h-full object-contain" />
            </div>
          ) : objectUrl ? (
            <iframe title="Attachment" src={objectUrl} className="w-full h-full border-0 bg-white" />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Tab = "bids" | "precontract" | "contract";

export default function TenderDashboard({
  readOnly = false,
  initialTab = "bids",
}: {
  readOnly?: boolean;
  initialTab?: Tab;
} = {}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const letterPath = readOnly ? "/hod/letter" : "/tender/letter";
  const [tab, setTab] = useUrlTab<Tab>(initialTab);
  const [search, setSearch] = useState("");
  const [workCategoryFilter, setWorkCategoryFilter] = useState("ALL");
  const [clientFilter, setClientFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<TenderBidStatus | "ALL">("ALL");
  const [stateFilter, setStateFilter] = useState("ALL");
  const [bidderFilter, setBidderFilter] = useState("ALL");
  const [authorityFilter, setAuthorityFilter] = useState("ALL");
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedBid, setSelectedBid] = useState<TenderBidItem | null>(null);

  const emptyBid = {
    nameOfWork: "",
    nameOfBidder: "",
    bidInvitingAuthority: "",
    bidInvitingAuthorityAddress: "",
    tenderId: "",
    projectLengthKm: 0,
    workCategory: "",
    client: "",
    state: "",
    emd: 0,
    emdType: "",
    emdBank: "",
    emdIssuedDate: "" as string,
    emdNumber: "",
    emdValidUpto: "" as string,
    tenderFees: 0,
    infraconFees: 0,
    ecv: 0,
    bidAmount: 0,
    aboveBelowPercent: 0,
    status: "NOT_ALLOTTED" as TenderBidStatus,
    remarks: "",
  };
  const [newBid, setNewBid] = useState(emptyBid);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["tender-bids"],
    queryFn: () => api.getTenderBids({ page: 1, limit: 500 }),
    staleTime: 2 * 60 * 1000
  });

  const items = data?.items ?? [];

  const createMutation = useMutation({
    mutationFn: (payload: typeof newBid) => api.createTenderBid(payload),
    onSuccess: (_data, payload) => {
      rememberOption(TENDER_OPTION_STORAGE_KEYS.bidders, String(payload.nameOfBidder || ""));
      rememberOption(TENDER_OPTION_STORAGE_KEYS.authorities, String(payload.bidInvitingAuthority || ""));
      rememberOption(TENDER_OPTION_STORAGE_KEYS.authorityAddresses, String(payload.bidInvitingAuthorityAddress || ""));
      toast.success("Tender bid added");
      queryClient.invalidateQueries({ queryKey: ["tender-bids"] });
      setShowAddForm(false);
      setNewBid(emptyBid);
    },
    onError: (e) => toast.error(e.message)
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<TenderBidItem> }) => api.updateTenderBid(id, payload),
    onSuccess: (_data, variables) => {
      const payload = variables.payload;
      if (payload.nameOfBidder) rememberOption(TENDER_OPTION_STORAGE_KEYS.bidders, payload.nameOfBidder);
      if (payload.bidInvitingAuthority) rememberOption(TENDER_OPTION_STORAGE_KEYS.authorities, payload.bidInvitingAuthority);
      if (payload.bidInvitingAuthorityAddress) {
        rememberOption(TENDER_OPTION_STORAGE_KEYS.authorityAddresses, payload.bidInvitingAuthorityAddress);
      }
      toast.success("Updated");
      queryClient.invalidateQueries({ queryKey: ["tender-bids"] });
    },
    onError: (e) => toast.error(e.message)
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteTenderBid(id),
    onSuccess: () => {
      toast.success("Deleted");
      queryClient.invalidateQueries({ queryKey: ["tender-bids"] });
    },
    onError: (e) => toast.error(e.message)
  });

  const uniqueBidders = useMemo(() => [...new Set(items.map((b) => b.nameOfBidder).filter(Boolean))].sort(), [items]);
  const uniqueAuthorities = useMemo(() => [...new Set(items.map((b) => b.bidInvitingAuthority).filter(Boolean))].sort(), [items]);
  const uniqueAuthorityAddresses = useMemo(
    () => [...new Set(items.map((b) => b.bidInvitingAuthorityAddress).filter(Boolean))].sort(),
    [items]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((bid) => {
      if ((tab === "precontract" || tab === "contract") && bid.status !== "ALLOTTED") return false;
      if (tab === "bids") {
        if (workCategoryFilter !== "ALL" && bid.workCategory !== workCategoryFilter) return false;
        if (clientFilter !== "ALL" && bid.client !== clientFilter) return false;
        if (statusFilter !== "ALL" && bid.status !== statusFilter) return false;
        if (stateFilter !== "ALL" && bid.state !== stateFilter) return false;
        if (bidderFilter !== "ALL" && bid.nameOfBidder !== bidderFilter) return false;
        if (authorityFilter !== "ALL" && bid.bidInvitingAuthority !== authorityFilter) return false;
      }
      if (!q) return true;
      return [bid.nameOfWork, bid.workCategory, bid.client, bid.state, bid.nameOfBidder, bid.bidInvitingAuthority].join(" ").toLowerCase().includes(q);
    });
  }, [items, search, workCategoryFilter, clientFilter, statusFilter, stateFilter, bidderFilter, authorityFilter, tab]);

  const clearFilters = () => {
    setSearch("");
    setWorkCategoryFilter("ALL");
    setClientFilter("ALL");
    setStatusFilter("ALL");
    setStateFilter("ALL");
    setBidderFilter("ALL");
    setAuthorityFilter("ALL");
  };

  const allottedCount = useMemo(() => items.filter((b) => b.status === "ALLOTTED").length, [items]);

  const bidAmountTotals = useMemo(() => {
    return filtered.reduce(
      (acc, bid) => ({
        emd: acc.emd + (Number(bid.emd) || 0),
        tenderFees: acc.tenderFees + (Number(bid.tenderFees) || 0),
        infraconFees: acc.infraconFees + (Number(bid.infraconFees) || 0),
        ecv: acc.ecv + (Number(bid.ecv) || 0),
        bidAmount: acc.bidAmount + (Number(bid.bidAmount) || 0),
      }),
      { emd: 0, tenderFees: 0, infraconFees: 0, ecv: 0, bidAmount: 0 }
    );
  }, [filtered]);

  return (
    <PageWrapper>
      <AttachmentViewer />
      <div className="page-header flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="page-title inline-flex items-center gap-2">
            <Gavel className="h-6 w-6" /> Tender Management
          </h1>
          <p className="page-subtitle">
            {readOnly
              ? "View tender bids, pre-contract, and contract activities."
              : "Manage tender bids, pre-contract, and contract activities."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary" className="rounded-full">
            Showing {filtered.length} of {items.length}
          </Badge>
          {tab === "bids" ? (
            <ExportButtons
              disabled={filtered.length === 0}
              onExcel={exportTenderBids(filtered, "Submitted-Bids").excel}
              onPdf={exportTenderBids(filtered, "Submitted-Bids").pdf}
            />
          ) : null}
          <Button size="sm" variant="outline" className="gap-1" disabled={isFetching} onClick={() => refetch()}>
            {isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCcw className="h-3.5 w-3.5" />}
            Refresh
          </Button>
          {!readOnly && tab === "bids" && (
            <Button size="sm" className="gap-1" onClick={() => setShowAddForm(!showAddForm)}>
              <Plus className="h-3.5 w-3.5" /> Add Bid
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-secondary/40 rounded-lg w-fit">
        <button
          className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${tab === "bids" ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"}`}
          onClick={() => setTab("bids")}
        >
          <span className="inline-flex items-center gap-1.5">
            <Gavel className="h-4 w-4" /> Submitted Bids
          </span>
        </button>
        <button
          className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${tab === "precontract" ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"}`}
          onClick={() => setTab("precontract")}
        >
          <span className="inline-flex items-center gap-1.5">
            <Cog className="h-4 w-4" /> Pre-Contract
            {allottedCount > 0 && <Badge variant="secondary" className="rounded-full text-[10px] px-1.5 py-0">{allottedCount}</Badge>}
          </span>
        </button>
        <button
          className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${tab === "contract" ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"}`}
          onClick={() => setTab("contract")}
        >
          <span className="inline-flex items-center gap-1.5">
            <ClipboardList className="h-4 w-4" /> Contract
            {allottedCount > 0 && <Badge variant="secondary" className="rounded-full text-[10px] px-1.5 py-0">{allottedCount}</Badge>}
          </span>
        </button>
      </div>

      {/* Bids Tab */}
      {tab === "bids" && (
        <>
          <div className="glass-panel p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="text-xs text-muted-foreground mb-1.5 block">Search</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input className="pl-9" placeholder="Name of work, client, state, bidder..." value={search} onChange={(e) => setSearch(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">Bid Inviting Authority</label>
                <Select value={authorityFilter} onValueChange={setAuthorityFilter}>
                  <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All</SelectItem>
                    {uniqueAuthorities.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">Work Category</label>
                <Select value={workCategoryFilter} onValueChange={setWorkCategoryFilter}>
                  <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All</SelectItem>
                    {WORK_CATEGORY_OPTIONS.map((o) => <SelectItem key={o.code} value={o.code}>{o.code} — {o.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">Client</label>
                <Select value={clientFilter} onValueChange={setClientFilter}>
                  <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All</SelectItem>
                    {CLIENT_OPTIONS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">Bidder</label>
                <Select value={bidderFilter} onValueChange={setBidderFilter}>
                  <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All</SelectItem>
                    {uniqueBidders.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">State / Region</label>
                <Select value={stateFilter} onValueChange={setStateFilter}>
                  <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All</SelectItem>
                    {ALL_LOCATIONS.map((loc) => <SelectItem key={loc} value={loc}>{loc}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">Status</label>
                <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as TenderBidStatus | "ALL")}>
                  <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All</SelectItem>
                    <SelectItem value="ALLOTTED">Allotted</SelectItem>
                    <SelectItem value="NOT_ALLOTTED">Not Allotted</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-end">
              <Button size="sm" variant="ghost" className="gap-1" onClick={clearFilters}>
                <X className="h-3.5 w-3.5" /> Clear filters
              </Button>
            </div>
          </div>

          {/* Add Bid Modal */}
          {!readOnly && showAddForm && (
            <AddBidModal
              newBid={newBid}
              setNewBid={(bid) => setNewBid(bid as typeof newBid)}
              isPending={createMutation.isPending}
              onSave={() => createMutation.mutate(newBid)}
              onClose={() => setShowAddForm(false)}
              bidderOptions={uniqueBidders}
              authorityOptions={uniqueAuthorities}
              authorityAddressOptions={uniqueAuthorityAddresses}
            />
          )}

          {isLoading ? (
            <div className="glass-panel p-10 text-center text-muted-foreground inline-flex items-center justify-center gap-2 w-full">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading bids...
            </div>
          ) : filtered.length === 0 ? (
            <div className="glass-panel p-10 text-center text-muted-foreground">No bids match the selected filters.</div>
          ) : (
            <div className="glass-panel overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm table-fixed min-w-[1380px]">
                  <thead>
                    <tr className="text-muted-foreground border-b border-border/30">
                      <th className="text-left font-medium p-2.5 w-10">Sr</th>
                      <th className="text-left font-medium p-2.5 w-[18%]">Name of Work</th>
                      <th className="text-left font-medium p-2.5 w-[10%]">Bidder</th>
                      <th className="text-left font-medium p-2.5 w-[11%]">Bid Inviting Authority</th>
                      <th className="text-left font-medium p-2.5 w-[8%]">Tender ID</th>
                      <th className="text-right font-medium p-2.5 w-[5%]">Length</th>
                      <th className="text-left font-medium p-2.5 w-[4%]">W.C.</th>
                      <th className="text-left font-medium p-2.5 w-[5%]">Client</th>
                      <th className="text-left font-medium p-2.5 w-[6%]">State</th>
                      <th className="text-left font-medium p-2.5 w-[6%]">EMD Type</th>
                      <th className="text-right font-medium p-2.5 w-[7%]">EMD Amt</th>
                      <th className="text-right font-medium p-2.5 w-[7%]">
                        <span className="block leading-tight">Tender Fees</span>
                        <span className="block text-[10px] font-normal text-muted-foreground leading-tight">Infracon</span>
                      </th>
                      <th className="text-right font-medium p-2.5 w-[7%]">ECV</th>
                      <th className="text-right font-medium p-2.5 w-[7%]">Bid Amount</th>
                      <th className="text-right font-medium p-2.5 w-[6%]">Above / Below</th>
                      <th className="text-center font-medium p-2.5 w-[8%]">Status</th>
                      <th className="text-center font-medium p-2.5 w-24">Letter</th>
                      <th className="text-right font-medium p-2.5 w-20"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((bid) => (
                      <tr
                        key={bid.id}
                        className="border-b border-border/20 hover:bg-secondary/20 cursor-pointer"
                        onClick={() => setSelectedBid(bid)}
                      >
                        <td className="p-2.5 align-top font-medium tabular-nums">{bid.srNo}</td>
                        <td className="p-2.5 align-top">
                          <p className="leading-snug break-words whitespace-normal">{bid.nameOfWork}</p>
                        </td>
                        <td className="p-2.5 align-top">
                          <p className="leading-snug break-words whitespace-normal">{bid.nameOfBidder || "—"}</p>
                        </td>
                        <td className="p-2.5 align-top">
                          <p className="leading-snug break-words whitespace-normal">{bid.bidInvitingAuthority || "—"}</p>
                        </td>
                        <td className="p-2.5 align-top text-xs font-mono break-all">{bid.tenderId || "—"}</td>
                        <td className="p-2.5 align-top text-right tabular-nums">{bid.projectLengthKm ?? "—"}</td>
                        <td className="p-2.5 align-top font-mono text-xs">{bid.workCategory}</td>
                        <td className="p-2.5 align-top">
                          <p className="leading-snug break-words whitespace-normal">{bid.client}</p>
                        </td>
                        <td className="p-2.5 align-top">
                          <p className="leading-snug break-words whitespace-normal">{bid.state || "—"}</p>
                        </td>
                        <td className="p-2.5 align-top text-xs">
                          <p className="leading-snug break-words whitespace-normal">{bid.emdType || "—"}</p>
                        </td>
                        <td className="p-2.5 align-top text-right tabular-nums text-xs leading-snug">{formatCurrency(bid.emd)}</td>
                        <td className="p-2.5 align-top text-right text-xs leading-snug">
                          <div className="tabular-nums">{formatCurrency(bid.tenderFees)}</div>
                          <div className="text-muted-foreground tabular-nums mt-0.5">{formatCurrency(bid.infraconFees)}</div>
                        </td>
                        <td className="p-2.5 align-top text-right tabular-nums text-xs leading-snug">{formatCurrency(bid.ecv)}</td>
                        <td className="p-2.5 align-top text-right tabular-nums text-xs leading-snug">{formatCurrency(bid.bidAmount)}</td>
                        <td className="p-2.5 align-top text-right tabular-nums text-xs leading-snug">{formatAboveBelow(bid.aboveBelowPercent)}</td>
                        <td className="p-2.5 align-top text-center" onClick={(e) => e.stopPropagation()}>
                          {readOnly ? (
                            <Badge variant={bid.status === "ALLOTTED" ? "secondary" : "outline"}>
                              {bid.status === "ALLOTTED" ? "Allotted" : "Not Allotted"}
                            </Badge>
                          ) : (
                            <Select
                              value={bid.status}
                              onValueChange={(v) => updateMutation.mutate({ id: bid.id, payload: { status: v as TenderBidStatus } })}
                            >
                              <SelectTrigger className="h-7 w-full max-w-[120px] mx-auto text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="ALLOTTED">Allotted</SelectItem>
                                <SelectItem value="NOT_ALLOTTED">Not Allotted</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        </td>
                        <td className="p-2.5 align-top text-center" onClick={(e) => e.stopPropagation()}>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 text-xs"
                            onClick={() => navigate(`${letterPath}?id=${bid.id}`)}
                          >
                            <FileText className="h-3 w-3" />
                            Preview
                          </Button>
                        </td>
                        <td className="p-2.5 align-top text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 w-7 p-0"
                              onClick={() => setSelectedBid(bid)}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            {!readOnly && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-destructive"
                                onClick={() => {
                                  if (window.confirm("Delete this bid?")) deleteMutation.mutate(bid.id);
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border/50 bg-secondary/30 font-semibold text-xs">
                      <td className="p-2.5" colSpan={10}>Total ({filtered.length})</td>
                      <td className="p-2.5 text-right tabular-nums">{formatCurrency(bidAmountTotals.emd)}</td>
                      <td className="p-2.5 text-right tabular-nums leading-snug">
                        <div>{formatCurrency(bidAmountTotals.tenderFees)}</div>
                        <div className="text-muted-foreground font-normal mt-0.5">{formatCurrency(bidAmountTotals.infraconFees)}</div>
                      </td>
                      <td className="p-2.5 text-right tabular-nums">{formatCurrency(bidAmountTotals.ecv)}</td>
                      <td className="p-2.5 text-right tabular-nums">{formatCurrency(bidAmountTotals.bidAmount)}</td>
                      <td className="p-2.5" colSpan={3}></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Pre-Contract Tab */}
      {tab === "precontract" && (
        <PreContractSection readOnly={readOnly} allottedBids={items.filter((b) => b.status === "ALLOTTED")} />
      )}

      {/* Contract Tab */}
      {tab === "contract" && (
        <ContractSection readOnly={readOnly} allottedBids={items.filter((b) => b.status === "ALLOTTED")} />
      )}

      {/* Tender Detail Modal */}
      {selectedBid && (
        <TenderBidDetailModal
          bid={selectedBid}
          readOnly={readOnly}
          letterPath={letterPath}
          bidderOptions={uniqueBidders}
          authorityOptions={uniqueAuthorities}
          authorityAddressOptions={uniqueAuthorityAddresses}
          onClose={() => setSelectedBid(null)}
          onUpdated={(updated) => setSelectedBid(updated)}
        />
      )}
    </PageWrapper>
  );
}

function TenderBidDetailModal({
  bid,
  readOnly = false,
  letterPath = "/tender/letter",
  bidderOptions,
  authorityOptions,
  authorityAddressOptions,
  onClose,
  onUpdated,
}: {
  bid: TenderBidItem;
  readOnly?: boolean;
  letterPath?: string;
  bidderOptions: string[];
  authorityOptions: string[];
  authorityAddressOptions: string[];
  onClose: () => void;
  onUpdated: (bid: TenderBidItem) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(bid);
  const emdFileRef = useRef<HTMLInputElement>(null);
  const [emdUploading, setEmdUploading] = useState(false);

  useEffect(() => {
    setDraft(bid);
    setEditing(false);
  }, [bid]);

  const set = (field: keyof TenderBidItem | string, value: unknown) => {
    setDraft((prev) => {
      const next = { ...prev, [field]: value } as TenderBidItem;
      if (field === "ecv" || field === "bidAmount") {
        next.aboveBelowPercent = calcAboveBelowPercent(
          Number(field === "ecv" ? value : next.ecv) || 0,
          Number(field === "bidAmount" ? value : next.bidAmount) || 0
        );
      }
      return next;
    });
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      api.updateTenderBid(bid.id, {
        nameOfWork: draft.nameOfWork,
        nameOfBidder: draft.nameOfBidder,
        bidInvitingAuthority: draft.bidInvitingAuthority,
        bidInvitingAuthorityAddress: draft.bidInvitingAuthorityAddress,
        tenderId: draft.tenderId,
        projectLengthKm: draft.projectLengthKm,
        workCategory: draft.workCategory,
        client: draft.client,
        state: draft.state,
        emd: draft.emd,
        emdType: draft.emdType,
        emdBank: draft.emdBank,
        emdIssuedDate: draft.emdIssuedDate ?? null,
        emdNumber: draft.emdNumber,
        emdValidUpto: draft.emdValidUpto ?? null,
        emdLetterUrl: draft.emdLetterUrl ?? null,
        tenderFees: draft.tenderFees,
        infraconFees: draft.infraconFees,
        ecv: draft.ecv,
        bidAmount: draft.bidAmount,
        aboveBelowPercent: draft.aboveBelowPercent,
        status: draft.status,
        remarks: draft.remarks,
      }),
    onSuccess: (updated) => {
      rememberOption(TENDER_OPTION_STORAGE_KEYS.bidders, updated.nameOfBidder);
      rememberOption(TENDER_OPTION_STORAGE_KEYS.authorities, updated.bidInvitingAuthority);
      rememberOption(TENDER_OPTION_STORAGE_KEYS.authorityAddresses, updated.bidInvitingAuthorityAddress);
      toast.success("Tender bid updated");
      queryClient.invalidateQueries({ queryKey: ["tender-bids"] });
      onUpdated(updated);
      setEditing(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const wcLabel = WORK_CATEGORY_OPTIONS.find((o) => o.code === bid.workCategory)?.label ?? bid.workCategory;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-3xl rounded-2xl border border-border bg-card shadow-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="shrink-0 bg-card border-b border-border/40 px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <p className="font-semibold">Tender Bid Details{readOnly ? " (read-only)" : ""}</p>
            <p className="text-xs text-muted-foreground">Sr #{bid.srNo}</p>
          </div>
          <div className="flex items-center gap-2">
            {!readOnly && !editing ? (
              <Button size="sm" variant="outline" className="gap-1" onClick={() => setEditing(true)}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              className="gap-1"
              onClick={() => {
                onClose();
                navigate(`${letterPath}?id=${bid.id}`);
              }}
            >
              <FileText className="h-3.5 w-3.5" />
              {bid.status === "ALLOTTED" ? "LOA Letter" : "EMD Return Letter"}
            </Button>
            <Button size="sm" variant="ghost" onClick={onClose}>Close</Button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          {!editing ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <DetailField label="Sr No" value={String(bid.srNo)} />
              <DetailField label="Status" value={bid.status === "ALLOTTED" ? "Allotted" : "Not Allotted"} />
              <div className="sm:col-span-2"><DetailField label="Name of Work" value={bid.nameOfWork} /></div>
              <DetailField label="Name of Bidder" value={bid.nameOfBidder} />
              <DetailField label="Bid Inviting Authority" value={bid.bidInvitingAuthority} />
              <div className="sm:col-span-2"><DetailField label="Authority Address" value={bid.bidInvitingAuthorityAddress} /></div>
              <DetailField label="Tender ID" value={bid.tenderId} />
              <DetailField label="Project Length (Km)" value={bid.projectLengthKm ? String(bid.projectLengthKm) : ""} />
              <DetailField label="Work Category" value={`${bid.workCategory} — ${wcLabel}`} />
              <DetailField label="Client" value={bid.client} />
              <DetailField label="State / Region" value={bid.state || "Not Selected"} />
              <DetailField label="Type of EMD" value={bid.emdType} />
              <DetailField label="EMD Amount" value={formatCurrency(bid.emd)} />
              <DetailField label="EMD Bank" value={bid.emdBank} />
              <DetailField label="EMD Issued Date" value={formatDate(bid.emdIssuedDate)} />
              <DetailField label="EMD No." value={bid.emdNumber} />
              <DetailField label="EMD Valid Upto" value={formatDate(bid.emdValidUpto)} />
              <DetailField label="Tender Fees" value={formatCurrency(bid.tenderFees)} />
              <DetailField label="Infracon Fees" value={formatCurrency(bid.infraconFees)} />
              <DetailField label="ECV" value={formatCurrency(bid.ecv)} />
              <DetailField label="Bid Amount" value={formatCurrency(bid.bidAmount)} />
              <DetailField label="Above / Below" value={formatAboveBelow(bid.aboveBelowPercent)} />
              <DetailField label="Letter Type" value={bid.status === "ALLOTTED" ? "LOA Request Letter" : "EMD Refund Letter"} />
              <div className="sm:col-span-2"><DetailField label="Remarks" value={bid.remarks} /></div>
              {bid.emdLetterUrl ? (
                <div className="rounded-xl border border-border/40 bg-secondary/20 px-3 py-2">
                  <p className="text-[11px] text-muted-foreground">EMD Attachment</p>
                  <button type="button" onClick={() => openAttachment(bid.emdLetterUrl)} className="mt-0.5 text-primary underline inline-flex items-center gap-1 text-sm">
                    <Eye className="h-3 w-3" /> View
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="text-xs text-muted-foreground mb-1 block">Name of Work</label>
                <Input value={draft.nameOfWork} onChange={(e) => set("nameOfWork", e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Name of Bidder</label>
                <CreatableSelect
                  value={draft.nameOfBidder || ""}
                  onValueChange={(v) => set("nameOfBidder", v)}
                  baseOptions={[...DEFAULT_BIDDER_OPTIONS]}
                  learnedOptions={bidderOptions}
                  storageKey={TENDER_OPTION_STORAGE_KEYS.bidders}
                  placeholder="Select bidder"
                  otherPlaceholder="Enter bidder name"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Bid Inviting Authority</label>
                <CreatableSelect
                  value={draft.bidInvitingAuthority || ""}
                  onValueChange={(v) => set("bidInvitingAuthority", v)}
                  learnedOptions={authorityOptions}
                  storageKey={TENDER_OPTION_STORAGE_KEYS.authorities}
                  placeholder="Select authority"
                  otherPlaceholder="Enter authority name"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-1">
                <label className="text-xs text-muted-foreground mb-1 block">Authority Address</label>
                <CreatableSelect
                  value={draft.bidInvitingAuthorityAddress || ""}
                  onValueChange={(v) => set("bidInvitingAuthorityAddress", v)}
                  learnedOptions={authorityAddressOptions}
                  storageKey={TENDER_OPTION_STORAGE_KEYS.authorityAddresses}
                  placeholder="Select address"
                  otherPlaceholder="Enter authority address"
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Tender ID</label>
                <Input value={draft.tenderId || ""} onChange={(e) => set("tenderId", e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Project Length (Km)</label>
                <Input type="number" value={draft.projectLengthKm || ""} onChange={(e) => set("projectLengthKm", Number(e.target.value))} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Work Category</label>
                <Select value={draft.workCategory} onValueChange={(v) => set("workCategory", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{WORK_CATEGORY_OPTIONS.map((o) => <SelectItem key={o.code} value={o.code}>{o.code} — {o.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Client</label>
                <Select value={draft.client} onValueChange={(v) => set("client", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CLIENT_OPTIONS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">State / Region</label>
                <LocationCombobox value={draft.state} onValueChange={(v) => set("state", v)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Status</label>
                <Select value={draft.status} onValueChange={(v) => set("status", v as TenderBidStatus)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALLOTTED">Allotted</SelectItem>
                    <SelectItem value="NOT_ALLOTTED">Not Allotted</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">EMD Amount</label>
                <Input type="number" value={draft.emd || ""} onChange={(e) => set("emd", Number(e.target.value))} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Type of EMD</label>
                <div className="flex items-center gap-1.5">
                  <Select value={draft.emdType || "NONE"} onValueChange={(v) => set("emdType", v === "NONE" ? "" : v)}>
                    <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">None</SelectItem>
                      {EMD_TYPE_OPTIONS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <input
                    ref={emdFileRef}
                    type="file"
                    className="hidden"
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (!f) return;
                      setEmdUploading(true);
                      try {
                        const result = await api.uploadFile(f);
                        set("emdLetterUrl", result.url);
                        toast.success("EMD attachment uploaded");
                      } catch {
                        toast.error("Upload failed");
                      } finally {
                        setEmdUploading(false);
                      }
                    }}
                  />
                  <Button type="button" size="sm" variant="outline" className="h-9 w-9 p-0 shrink-0" disabled={emdUploading} onClick={() => emdFileRef.current?.click()}>
                    {emdUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
                  </Button>
                  {draft.emdLetterUrl ? (
                    <Button type="button" size="sm" variant="default" className="h-9 w-9 p-0 shrink-0" onClick={() => openAttachment(draft.emdLetterUrl)}>
                      <Eye className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">EMD Bank</label>
                <Input value={draft.emdBank || ""} onChange={(e) => set("emdBank", e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">EMD Issued Date</label>
                <Input type="date" value={draft.emdIssuedDate ? new Date(draft.emdIssuedDate).toISOString().split("T")[0] : ""} onChange={(e) => set("emdIssuedDate", e.target.value || null)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">EMD No.</label>
                <Input value={draft.emdNumber || ""} onChange={(e) => set("emdNumber", e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">EMD Valid Upto</label>
                <Input type="date" value={draft.emdValidUpto ? new Date(draft.emdValidUpto).toISOString().split("T")[0] : ""} onChange={(e) => set("emdValidUpto", e.target.value || null)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Tender Fees</label>
                <Input type="number" value={draft.tenderFees || ""} onChange={(e) => set("tenderFees", Number(e.target.value))} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Infracon Fees</label>
                <Input type="number" value={draft.infraconFees || ""} onChange={(e) => set("infraconFees", Number(e.target.value))} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">ECV</label>
                <Input type="number" value={draft.ecv || ""} onChange={(e) => set("ecv", Number(e.target.value))} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Bid Amount</label>
                <Input type="number" value={draft.bidAmount || ""} onChange={(e) => set("bidAmount", Number(e.target.value))} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Above / Below</label>
                <Input readOnly value={formatAboveBelow(draft.aboveBelowPercent)} className="bg-secondary/30" />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="text-xs text-muted-foreground mb-1 block">Remarks</label>
                <Input value={draft.remarks || ""} onChange={(e) => set("remarks", e.target.value)} />
              </div>
            </div>
          )}
        </div>

        {editing ? (
          <div className="shrink-0 bg-card border-t border-border/40 px-5 py-3 flex gap-2 justify-end">
            <Button size="sm" variant="outline" onClick={() => { setDraft(bid); setEditing(false); }}>Cancel</Button>
            <Button size="sm" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              {saveMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
              Save
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ─── Pre-Contract Section (table view like bids) ─── */

function PreContractSection({ allottedBids, readOnly = false }: { allottedBids: TenderBidItem[]; readOnly?: boolean }) {
  const queryClient = useQueryClient();
  const [pcSearch, setPcSearch] = useState("");
  const [pcWcFilter, setPcWcFilter] = useState("ALL");
  const [pcClientFilter, setPcClientFilter] = useState("ALL");
  const [pcStateFilter, setPcStateFilter] = useState("ALL");
  const [pcBidderFilter, setPcBidderFilter] = useState("ALL");
  const [pcAuthorityFilter, setPcAuthorityFilter] = useState("ALL");
  const [selectedPcBid, setSelectedPcBid] = useState<TenderBidItem | null>(null);

  const { data: preContractData } = useQuery({
    queryKey: ["pre-contract-activities"],
    queryFn: () => api.getPreContractActivities({ page: 1, limit: 500 }),
    staleTime: 2 * 60 * 1000,
  });

  const preContractMap = useMemo(() => {
    const map = new Map<string, PreContractActivityItem>();
    for (const pc of preContractData?.items ?? []) {
      if (pc.tenderBidId) map.set(pc.tenderBidId, pc);
    }
    return map;
  }, [preContractData]);

  const pcBidders = useMemo(() => [...new Set(allottedBids.map((b) => b.nameOfBidder).filter(Boolean))].sort(), [allottedBids]);
  const pcAuthorities = useMemo(() => [...new Set(allottedBids.map((b) => b.bidInvitingAuthority).filter(Boolean))].sort(), [allottedBids]);

  const filtered = useMemo(() => {
    const q = pcSearch.trim().toLowerCase();
    return allottedBids.filter((bid) => {
      if (pcWcFilter !== "ALL" && bid.workCategory !== pcWcFilter) return false;
      if (pcClientFilter !== "ALL" && bid.client !== pcClientFilter) return false;
      if (pcStateFilter !== "ALL" && bid.state !== pcStateFilter) return false;
      if (pcBidderFilter !== "ALL" && bid.nameOfBidder !== pcBidderFilter) return false;
      if (pcAuthorityFilter !== "ALL" && bid.bidInvitingAuthority !== pcAuthorityFilter) return false;
      if (!q) return true;
      return [bid.nameOfWork, bid.workCategory, bid.client, bid.state, bid.nameOfBidder, bid.bidInvitingAuthority].join(" ").toLowerCase().includes(q);
    });
  }, [allottedBids, pcSearch, pcWcFilter, pcClientFilter, pcStateFilter, pcBidderFilter, pcAuthorityFilter]);

  const pcAmountTotals = useMemo(() => {
    return filtered.reduce(
      (acc, bid) => ({
        emd: acc.emd + (Number(bid.emd) || 0),
        tenderFees: acc.tenderFees + (Number(bid.tenderFees) || 0),
        infraconFees: acc.infraconFees + (Number(bid.infraconFees) || 0),
        ecv: acc.ecv + (Number(bid.ecv) || 0),
        bidAmount: acc.bidAmount + (Number(bid.bidAmount) || 0),
      }),
      { emd: 0, tenderFees: 0, infraconFees: 0, ecv: 0, bidAmount: 0 }
    );
  }, [filtered]);

  const clearPcFilters = () => { setPcSearch(""); setPcWcFilter("ALL"); setPcClientFilter("ALL"); setPcStateFilter("ALL"); setPcBidderFilter("ALL"); setPcAuthorityFilter("ALL"); };

  if (allottedBids.length === 0) {
    return <div className="glass-panel p-10 text-center text-muted-foreground">No allotted tenders yet. Change a bid&apos;s status to &quot;Allotted&quot; to see it here.</div>;
  }

  return (
    <>
      <div className="flex justify-end gap-2 flex-wrap">
        <Badge variant="secondary" className="rounded-full">
          Showing {filtered.length} of {allottedBids.length}
        </Badge>
        <ExportButtons
          disabled={filtered.length === 0}
          onExcel={exportTenderBids(filtered, "Pre-Contract").excel}
          onPdf={exportTenderBids(filtered, "Pre-Contract").pdf}
        />
      </div>
      {/* Filters */}
      <div className="glass-panel p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="text-xs text-muted-foreground mb-1.5 block">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Name of work, client, state, bidder..." value={pcSearch} onChange={(e) => setPcSearch(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block">Bid Inviting Authority</label>
            <Select value={pcAuthorityFilter} onValueChange={setPcAuthorityFilter}>
              <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All</SelectItem>
                {pcAuthorities.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block">Work Category</label>
            <Select value={pcWcFilter} onValueChange={setPcWcFilter}>
              <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All</SelectItem>
                {WORK_CATEGORY_OPTIONS.map((o) => <SelectItem key={o.code} value={o.code}>{o.code} — {o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block">Client</label>
            <Select value={pcClientFilter} onValueChange={setPcClientFilter}>
              <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All</SelectItem>
                {CLIENT_OPTIONS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block">Bidder</label>
            <Select value={pcBidderFilter} onValueChange={setPcBidderFilter}>
              <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All</SelectItem>
                {pcBidders.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block">State / Region</label>
            <Select value={pcStateFilter} onValueChange={setPcStateFilter}>
              <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All</SelectItem>
                {ALL_LOCATIONS.map((loc) => <SelectItem key={loc} value={loc}>{loc}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex justify-end">
          <Button size="sm" variant="ghost" className="gap-1" onClick={clearPcFilters}>
            <X className="h-3.5 w-3.5" /> Clear filters
          </Button>
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="glass-panel p-10 text-center text-muted-foreground">No allotted bids match the filters.</div>
      ) : (
        <div className="glass-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-fixed min-w-[1300px]">
              <thead>
                <tr className="text-muted-foreground border-b border-border/30">
                  <th className="text-left font-medium p-2.5 w-10">Sr</th>
                  <th className="text-left font-medium p-2.5 w-[20%]">Name of Work</th>
                  <th className="text-left font-medium p-2.5 w-[10%]">Bidder</th>
                  <th className="text-left font-medium p-2.5 w-[12%]">Bid Inviting Authority</th>
                  <th className="text-left font-medium p-2.5 w-[8%]">Tender ID</th>
                  <th className="text-right font-medium p-2.5 w-[5%]">Length</th>
                  <th className="text-left font-medium p-2.5 w-[4%]">W.C.</th>
                  <th className="text-left font-medium p-2.5 w-[6%]">Client</th>
                  <th className="text-left font-medium p-2.5 w-[6%]">State</th>
                  <th className="text-left font-medium p-2.5 w-[6%]">EMD Type</th>
                  <th className="text-right font-medium p-2.5 w-[7%]">EMD Amt</th>
                  <th className="text-right font-medium p-2.5 w-[7%]">
                    <span className="block leading-tight">Tender Fees</span>
                    <span className="block text-[10px] font-normal text-muted-foreground leading-tight">Infracon</span>
                  </th>
                  <th className="text-right font-medium p-2.5 w-[7%]">ECV</th>
                  <th className="text-right font-medium p-2.5 w-[7%]">Bid Amount</th>
                  <th className="text-right font-medium p-2.5 w-[6%]">Above / Below</th>
                  <th className="text-center font-medium p-2.5 w-[8%]">Pre-Contract</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((bid) => {
                  const hasPC = preContractMap.has(bid.id);
                  return (
                    <tr
                      key={bid.id}
                      className="border-b border-border/20 hover:bg-secondary/20 cursor-pointer"
                      onClick={() => setSelectedPcBid(bid)}
                    >
                      <td className="p-2.5 align-top font-medium tabular-nums">{bid.srNo}</td>
                      <td className="p-2.5 align-top">
                        <p className="leading-snug break-words whitespace-normal">{bid.nameOfWork}</p>
                      </td>
                      <td className="p-2.5 align-top">
                        <p className="leading-snug break-words whitespace-normal">{bid.nameOfBidder || "—"}</p>
                      </td>
                      <td className="p-2.5 align-top">
                        <p className="leading-snug break-words whitespace-normal">{bid.bidInvitingAuthority || "—"}</p>
                      </td>
                      <td className="p-2.5 align-top text-xs font-mono break-all">{bid.tenderId || "—"}</td>
                      <td className="p-2.5 align-top text-right tabular-nums">{bid.projectLengthKm ?? "—"}</td>
                      <td className="p-2.5 align-top font-mono text-xs">{bid.workCategory}</td>
                      <td className="p-2.5 align-top">
                        <p className="leading-snug break-words whitespace-normal">{bid.client}</p>
                      </td>
                      <td className="p-2.5 align-top">
                        <p className="leading-snug break-words whitespace-normal">{bid.state || "—"}</p>
                      </td>
                      <td className="p-2.5 align-top text-xs">
                        <p className="leading-snug break-words whitespace-normal">{bid.emdType || "—"}</p>
                      </td>
                      <td className="p-2.5 align-top text-right tabular-nums text-xs leading-snug">{formatCurrency(bid.emd)}</td>
                      <td className="p-2.5 align-top text-right text-xs leading-snug">
                        <div className="tabular-nums">{formatCurrency(bid.tenderFees)}</div>
                        <div className="text-muted-foreground tabular-nums mt-0.5">{formatCurrency(bid.infraconFees)}</div>
                      </td>
                      <td className="p-2.5 align-top text-right tabular-nums text-xs leading-snug">{formatCurrency(bid.ecv)}</td>
                      <td className="p-2.5 align-top text-right tabular-nums text-xs leading-snug">{formatCurrency(bid.bidAmount)}</td>
                      <td className="p-2.5 align-top text-right tabular-nums text-xs leading-snug">{formatAboveBelow(bid.aboveBelowPercent)}</td>
                      <td className="p-2.5 align-top text-center">
                        <Badge variant={hasPC ? "secondary" : "outline"} className="text-[10px]">
                          {hasPC ? "Active" : "Not Created"}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border/50 bg-secondary/30 font-semibold text-xs">
                  <td className="p-2.5" colSpan={10}>Total ({filtered.length})</td>
                  <td className="p-2.5 text-right tabular-nums">{formatCurrency(pcAmountTotals.emd)}</td>
                  <td className="p-2.5 text-right tabular-nums leading-snug">
                    <div>{formatCurrency(pcAmountTotals.tenderFees)}</div>
                    <div className="text-muted-foreground font-normal mt-0.5">{formatCurrency(pcAmountTotals.infraconFees)}</div>
                  </td>
                  <td className="p-2.5 text-right tabular-nums">{formatCurrency(pcAmountTotals.ecv)}</td>
                  <td className="p-2.5 text-right tabular-nums">{formatCurrency(pcAmountTotals.bidAmount)}</td>
                  <td className="p-2.5"></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Pre-Contract Detail Modal */}
      {selectedPcBid && (
        <PreContractDetailModal
          bid={selectedPcBid}
          readOnly={readOnly}
          preContract={preContractMap.get(selectedPcBid.id) ?? null}
          onClose={() => setSelectedPcBid(null)}
          onRefresh={() => queryClient.invalidateQueries({ queryKey: ["pre-contract-activities"] })}
        />
      )}
    </>
  );
}

/* ─── Pre-Contract Detail Modal ─── */

function PreContractDetailModal({
  bid,
  readOnly = false,
  preContract,
  onClose,
  onRefresh,
}: {
  bid: TenderBidItem;
  readOnly?: boolean;
  preContract: PreContractActivityItem | null;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: tenderData } = useQuery({
    queryKey: ["tender-bids"],
    queryFn: () => api.getTenderBids({ page: 1, limit: 500 }),
    staleTime: 2 * 60 * 1000,
  });
  const tenderItems = tenderData?.items ?? [];
  const bidderOptions = useMemo(
    () => [...new Set(tenderItems.map((b) => b.nameOfBidder).filter(Boolean))].sort(),
    [tenderItems]
  );
  const authorityOptions = useMemo(
    () => [...new Set(tenderItems.map((b) => b.bidInvitingAuthority).filter(Boolean))].sort(),
    [tenderItems]
  );
  const authorityAddressOptions = useMemo(
    () => [...new Set(tenderItems.map((b) => b.bidInvitingAuthorityAddress).filter(Boolean))].sort(),
    [tenderItems]
  );

  const createMutation = useMutation({
    mutationFn: () =>
      api.createPreContractActivity({
        tenderBidId: bid.id,
        nameOfWork: bid.nameOfWork,
        workCategory: bid.workCategory,
        client: bid.client,
        state: bid.state,
      }),
    onSuccess: () => {
      toast.success("Pre-contract activity created");
      onRefresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      api.updatePreContractActivity(id, payload as Parameters<typeof api.updatePreContractActivity>[1]),
    onSuccess: () => {
      toast.success("Updated");
      queryClient.invalidateQueries({ queryKey: ["pre-contract-activities"] });
    },
    onError: (e) => toast.error(e.message),
  });

  const updateBidMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.updateTenderBid(bid.id, payload as Partial<TenderBidItem>),
    onSuccess: () => {
      toast.success("Tender bid updated");
      queryClient.invalidateQueries({ queryKey: ["tender-bids"] });
    },
    onError: (e) => toast.error(e.message),
  });

  const [editing, setEditing] = useState(false);
  const onBidUpdate = (field: string, value: unknown) => updateBidMutation.mutate({ [field]: value });
  const wcLabel = WORK_CATEGORY_OPTIONS.find((o) => o.code === bid.workCategory)?.label ?? bid.workCategory;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-6xl rounded-2xl border border-border bg-card shadow-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="shrink-0 bg-card border-b border-border/40 px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <p className="font-semibold">Pre-Contract Details{readOnly ? " (read-only)" : ""}</p>
            <p className="text-xs text-muted-foreground">Sr #{bid.srNo} · {wcLabel} ({bid.workCategory}) · {bid.client} · {bid.state || "No State"}</p>
          </div>
          <div className="flex items-center gap-2">
            {!readOnly && !editing ? (
              <Button size="sm" variant="outline" className="gap-1" onClick={() => setEditing(true)}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={onClose}><X className="h-4 w-4" /></Button>
          </div>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {!editing ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-border/40 bg-secondary/10 p-4">
                <p className="text-xs font-medium text-muted-foreground mb-3">Tender Bid Details</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 lg:col-span-3"><DetailField label="Name of Work" value={bid.nameOfWork} /></div>
                  <DetailField label="Name of Bidder" value={bid.nameOfBidder} />
                  <DetailField label="Bid Inviting Authority" value={bid.bidInvitingAuthority} />
                  <DetailField label="Authority Address" value={bid.bidInvitingAuthorityAddress} />
                  <DetailField label="Tender ID" value={bid.tenderId} />
                  <DetailField label="Work Category" value={`${bid.workCategory} — ${wcLabel}`} />
                  <DetailField label="Client" value={bid.client} />
                  <DetailField label="State / Region" value={bid.state} />
                  <DetailField label="EMD Amount" value={formatCurrency(bid.emd)} />
                  <DetailField label="Type of EMD" value={bid.emdType} />
                  <DetailField label="ECV" value={formatCurrency(bid.ecv)} />
                  <DetailField label="Bid Amount" value={formatCurrency(bid.bidAmount)} />
                  <DetailField label="Above / Below" value={formatAboveBelow(bid.aboveBelowPercent)} />
                </div>
              </div>
              {preContract ? (
                <div className="rounded-xl border border-border/40 bg-secondary/10 p-4">
                  <p className="text-xs font-medium text-muted-foreground mb-3">Pre-Contract Activity</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <DetailField label="Award / LOA Date" value={formatDate(preContract.awardOfProjectDate)} />
                    <DetailField label="Security Deposit Type" value={preContract.securityDepositType ? (SECURITY_DEPOSIT_TYPE_OPTIONS.find((o) => o.value === preContract.securityDepositType)?.label ?? preContract.securityDepositType) : ""} />
                    <DetailField label="SD Bank" value={preContract.sdBank} />
                    <DetailField label="SD Amount" value={formatCurrency(preContract.sdAmount)} />
                    <DetailField label="SD Expiry" value={formatDate(preContract.sdExpiryDate)} />
                    <DetailField label="Signing Agreement" value={formatDate(preContract.signingAgreementDate)} />
                    <DetailField label="Proceeding / WO" value={formatDate(preContract.proceedingOrderDate)} />
                    <DetailField label="PI/PL Policy No." value={preContract.piPlPolicyNo} />
                    <DetailField label="WC Policy No." value={preContract.wcPolicyNo} />
                    <div className="sm:col-span-2 lg:col-span-3"><DetailField label="Remarks" value={preContract.remarks} /></div>
                  </div>
                </div>
              ) : (
                <div className="text-center py-6">
                  <p className="text-muted-foreground text-sm mb-3">No pre-contract activity linked to this tender yet.</p>
                  {!readOnly && (
                    <Button size="sm" className="gap-1.5" disabled={createMutation.isPending} onClick={() => createMutation.mutate()}>
                      {createMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                      Create Pre-Contract Activity
                    </Button>
                  )}
                </div>
              )}
            </div>
          ) : (
          <>
          {/* Tender Bid Details — Editable */}
          <div className="rounded-xl border border-border/40 bg-secondary/10 p-4">
            <p className="text-xs font-medium text-muted-foreground mb-3">Tender Bid Details</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="text-xs text-muted-foreground mb-1 block">Name of Work</label>
                <Input defaultValue={bid.nameOfWork} onBlur={(e) => { if (e.target.value !== bid.nameOfWork) onBidUpdate("nameOfWork", e.target.value); }} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Name of Bidder</label>
                <CreatableSelect
                  value={bid.nameOfBidder || ""}
                  onValueChange={(v) => { if (v !== bid.nameOfBidder) onBidUpdate("nameOfBidder", v); }}
                  baseOptions={[...DEFAULT_BIDDER_OPTIONS]}
                  learnedOptions={bidderOptions}
                  storageKey={TENDER_OPTION_STORAGE_KEYS.bidders}
                  placeholder="Select bidder"
                  otherPlaceholder="Enter bidder name"
                  liveOther={false}
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Bid Inviting Authority</label>
                <CreatableSelect
                  value={bid.bidInvitingAuthority || ""}
                  onValueChange={(v) => { if (v !== bid.bidInvitingAuthority) onBidUpdate("bidInvitingAuthority", v); }}
                  learnedOptions={authorityOptions}
                  storageKey={TENDER_OPTION_STORAGE_KEYS.authorities}
                  placeholder="Select authority"
                  otherPlaceholder="Enter authority name"
                  liveOther={false}
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Address of Bid Inviting Authority</label>
                <CreatableSelect
                  value={bid.bidInvitingAuthorityAddress || ""}
                  onValueChange={(v) => { if (v !== bid.bidInvitingAuthorityAddress) onBidUpdate("bidInvitingAuthorityAddress", v); }}
                  learnedOptions={authorityAddressOptions}
                  storageKey={TENDER_OPTION_STORAGE_KEYS.authorityAddresses}
                  placeholder="Select address"
                  otherPlaceholder="Enter authority address"
                  liveOther={false}
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Tender ID</label>
                <Input defaultValue={bid.tenderId} onBlur={(e) => { if (e.target.value !== bid.tenderId) onBidUpdate("tenderId", e.target.value); }} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Project Length (Km)</label>
                <Input type="number" defaultValue={bid.projectLengthKm || ""} onBlur={(e) => { const v = Number(e.target.value); if (v !== bid.projectLengthKm) onBidUpdate("projectLengthKm", v); }} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Work Category</label>
                <Select value={bid.workCategory} onValueChange={(v) => onBidUpdate("workCategory", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{WORK_CATEGORY_OPTIONS.map((o) => <SelectItem key={o.code} value={o.code}>{o.code} — {o.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Client</label>
                <Select value={bid.client} onValueChange={(v) => onBidUpdate("client", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CLIENT_OPTIONS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">State / Region</label>
                <LocationCombobox value={bid.state} onValueChange={(v) => onBidUpdate("state", v)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">EMD Amount</label>
                <Input type="number" defaultValue={bid.emd || ""} onBlur={(e) => { const v = Number(e.target.value); if (v !== bid.emd) onBidUpdate("emd", v); }} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Type of EMD</label>
                <Select value={bid.emdType || "NONE"} onValueChange={(v) => onBidUpdate("emdType", v === "NONE" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent><SelectItem value="NONE">None</SelectItem>{EMD_TYPE_OPTIONS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">EMD Bank</label>
                <Input defaultValue={bid.emdBank} onBlur={(e) => { if (e.target.value !== bid.emdBank) onBidUpdate("emdBank", e.target.value); }} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">EMD Issued Date</label>
                <Input type="date" defaultValue={bid.emdIssuedDate ? new Date(bid.emdIssuedDate).toISOString().split("T")[0] : ""} onChange={(e) => onBidUpdate("emdIssuedDate", e.target.value || null)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">EMD No.</label>
                <Input defaultValue={bid.emdNumber} onBlur={(e) => { if (e.target.value !== bid.emdNumber) onBidUpdate("emdNumber", e.target.value); }} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">EMD Valid Upto</label>
                <Input type="date" defaultValue={bid.emdValidUpto ? new Date(bid.emdValidUpto).toISOString().split("T")[0] : ""} onChange={(e) => onBidUpdate("emdValidUpto", e.target.value || null)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Tender Fees</label>
                <Input type="number" defaultValue={bid.tenderFees || ""} onBlur={(e) => { const v = Number(e.target.value); if (v !== bid.tenderFees) onBidUpdate("tenderFees", v); }} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Infracon Fees</label>
                <Input type="number" defaultValue={bid.infraconFees || ""} onBlur={(e) => { const v = Number(e.target.value); if (v !== bid.infraconFees) onBidUpdate("infraconFees", v); }} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">ECV</label>
                <Input type="number" defaultValue={bid.ecv || ""} onBlur={(e) => { const v = Number(e.target.value) || 0; if (v !== bid.ecv) onBidUpdate("ecv", v); }} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Bid Amount</label>
                <Input type="number" defaultValue={bid.bidAmount || ""} onBlur={(e) => { const v = Number(e.target.value) || 0; if (v !== bid.bidAmount) onBidUpdate("bidAmount", v); }} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Above / Below</label>
                <Input readOnly value={formatAboveBelow(bid.aboveBelowPercent)} className="bg-secondary/30" />
              </div>
            </div>
          </div>

          {/* Pre-Contract Activity Form */}
          {!preContract ? (
            <div className="text-center py-6">
              <p className="text-muted-foreground text-sm mb-3">No pre-contract activity linked to this tender yet.</p>
              <Button size="sm" className="gap-1.5" disabled={createMutation.isPending} onClick={() => createMutation.mutate()}>
                {createMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Create Pre-Contract Activity
              </Button>
            </div>
          ) : (
            <PreContractForm
              preContract={preContract}
              onUpdate={(field, value) => updateMutation.mutate({ id: preContract.id, payload: { [field]: value } })}
            />
          )}
          </>
          )}
        </div>
        {editing && (
          <div className="shrink-0 bg-card border-t border-border/40 px-5 py-3 flex gap-2 justify-end">
            <Button size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={updateMutation.isPending}
              onClick={() => {
                toast.success("Pre-contract details saved");
                setEditing(false);
              }}
            >
              {updateMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
              Save
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Pre-Contract Form ─── */

function DateWithAttachment({
  label,
  dateValue,
  urlValue,
  onDateChange,
  onUrlChange,
}: {
  label: string;
  dateValue?: string | null;
  urlValue?: string | null;
  onDateChange: (val: string | null) => void;
  onUrlChange: (url: string | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [localUrl, setLocalUrl] = useState<string | null>(urlValue ?? null);

  useEffect(() => {
    setLocalUrl(urlValue ?? null);
  }, [urlValue]);

  const handleUpload = useCallback(async (file: File) => {
    setUploading(true);
    try {
      const result = await api.uploadFile(file);
      setLocalUrl(result.url);
      onUrlChange(result.url);
      toast.success(`${label} attachment uploaded`);
    } catch (e) {
      toast.error("Upload failed");
    } finally {
      setUploading(false);
    }
  }, [label, onUrlChange]);

  const displayDate = dateValue ? new Date(dateValue).toISOString().split("T")[0] : "";

  return (
    <div>
      <label className="text-xs text-muted-foreground mb-1 block">{label}</label>
      <div className="flex items-center gap-1.5">
        <Input
          type="date"
          className="flex-1"
          value={displayDate}
          onChange={(e) => onDateChange(e.target.value || null)}
        />
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleUpload(f);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-9 w-9 p-0 shrink-0"
          title={localUrl ? "Replace attachment" : "Upload attachment"}
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
        </Button>
        {localUrl ? (
          <Button
            type="button"
            size="sm"
            variant="default"
            className="h-9 w-9 p-0 shrink-0"
            title="View attachment"
            onClick={() => openAttachment(localUrl)}
          >
            <Eye className="h-4 w-4" />
          </Button>
        ) : null}
      </div>
      {localUrl ? (
        <p className="text-[10px] text-emerald-600 mt-0.5 flex items-center gap-1">
          <Paperclip className="h-3 w-3" /> Attachment uploaded
        </p>
      ) : null}
    </div>
  );
}

/* ─── Add Bid Modal ─── */

function AddBidModal({
  newBid,
  setNewBid,
  isPending,
  onSave,
  onClose,
  bidderOptions,
  authorityOptions,
  authorityAddressOptions,
}: {
  newBid: Record<string, unknown>;
  setNewBid: (bid: Record<string, unknown>) => void;
  isPending: boolean;
  onSave: () => void;
  onClose: () => void;
  bidderOptions: string[];
  authorityOptions: string[];
  authorityAddressOptions: string[];
}) {
  const emdFileRef = useRef<HTMLInputElement>(null);
  const [emdUploading, setEmdUploading] = useState(false);

  const handleEmdUpload = useCallback(async (file: File) => {
    setEmdUploading(true);
    try {
      const result = await api.uploadFile(file);
      setNewBid({ ...newBid, emdLetterUrl: result.url });
      toast.success("EMD attachment uploaded");
    } catch {
      toast.error("Upload failed");
    } finally {
      setEmdUploading(false);
    }
  }, [newBid, setNewBid]);

  const set = (field: string, value: unknown) => {
    const next = { ...newBid, [field]: value };
    if (field === "ecv" || field === "bidAmount") {
      next.aboveBelowPercent = calcAboveBelowPercent(
        Number(field === "ecv" ? value : next.ecv) || 0,
        Number(field === "bidAmount" ? value : next.bidAmount) || 0
      );
    }
    setNewBid(next);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-3xl rounded-2xl border border-border bg-card shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-card border-b border-border/40 px-5 py-4 flex items-center justify-between gap-3 z-10">
          <p className="font-semibold">New Tender Bid</p>
          <Button size="sm" variant="ghost" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="text-xs text-muted-foreground mb-1 block">Name of Work *</label>
              <Input value={newBid.nameOfWork as string} onChange={(e) => set("nameOfWork", e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Name of Bidder</label>
              <CreatableSelect
                value={(newBid.nameOfBidder as string) || ""}
                onValueChange={(v) => set("nameOfBidder", v)}
                baseOptions={[...DEFAULT_BIDDER_OPTIONS]}
                learnedOptions={bidderOptions}
                storageKey={TENDER_OPTION_STORAGE_KEYS.bidders}
                placeholder="Select bidder"
                otherPlaceholder="Enter bidder name"
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Name of Bid Inviting Authority</label>
              <CreatableSelect
                value={(newBid.bidInvitingAuthority as string) || ""}
                onValueChange={(v) => set("bidInvitingAuthority", v)}
                learnedOptions={authorityOptions}
                storageKey={TENDER_OPTION_STORAGE_KEYS.authorities}
                placeholder="Select authority"
                otherPlaceholder="Enter authority name"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs text-muted-foreground mb-1 block">Address of Bid Inviting Authority</label>
              <CreatableSelect
                value={(newBid.bidInvitingAuthorityAddress as string) || ""}
                onValueChange={(v) => set("bidInvitingAuthorityAddress", v)}
                learnedOptions={authorityAddressOptions}
                storageKey={TENDER_OPTION_STORAGE_KEYS.authorityAddresses}
                placeholder="Select address"
                otherPlaceholder="Enter authority address"
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Tender ID</label>
              <Input value={newBid.tenderId as string} onChange={(e) => set("tenderId", e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Project Length (Km)</label>
              <Input type="number" value={(newBid.projectLengthKm as number) || ""} onChange={(e) => set("projectLengthKm", Number(e.target.value))} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Work Category *</label>
              <Select value={newBid.workCategory as string} onValueChange={(v) => set("workCategory", v)}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  {WORK_CATEGORY_OPTIONS.map((o) => <SelectItem key={o.code} value={o.code}>{o.code} — {o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Client *</label>
              <Select value={newBid.client as string} onValueChange={(v) => set("client", v)}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  {CLIENT_OPTIONS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">State / Region *</label>
              <LocationCombobox value={newBid.state as string} onValueChange={(v) => set("state", v)} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">EMD Amount</label>
              <Input type="number" value={(newBid.emd as number) || ""} onChange={(e) => set("emd", Number(e.target.value))} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Type of EMD</label>
              <div className="flex items-center gap-1.5">
                <Select value={(newBid.emdType as string) || "NONE"} onValueChange={(v) => set("emdType", v === "NONE" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">None</SelectItem>
                    {EMD_TYPE_OPTIONS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
                <input
                  ref={emdFileRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleEmdUpload(f); e.target.value = ""; }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 w-9 p-0 shrink-0"
                  title={(newBid.emdLetterUrl as string) ? "Replace EMD attachment" : "Upload EMD attachment"}
                  disabled={emdUploading}
                  onClick={() => emdFileRef.current?.click()}
                >
                  {emdUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
                </Button>
                {(newBid.emdLetterUrl as string) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    className="h-9 w-9 p-0 shrink-0"
                    title="View EMD attachment"
                    onClick={() => openAttachment(newBid.emdLetterUrl as string)}
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                ) : null}
              </div>
              {(newBid.emdLetterUrl as string) ? (
                <p className="text-[10px] text-emerald-600 mt-0.5 flex items-center gap-1">
                  <Paperclip className="h-3 w-3" /> EMD attachment uploaded
                </p>
              ) : null}
            </div>
            {(newBid.emdType as string) && (
              <>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">EMD Bank</label>
                  <Input value={newBid.emdBank as string} onChange={(e) => set("emdBank", e.target.value)} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">EMD Issued Date</label>
                  <Input type="date" value={newBid.emdIssuedDate as string} onChange={(e) => set("emdIssuedDate", e.target.value)} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">EMD No.</label>
                  <Input value={newBid.emdNumber as string} onChange={(e) => set("emdNumber", e.target.value)} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">EMD Valid Upto</label>
                  <Input type="date" value={newBid.emdValidUpto as string} onChange={(e) => set("emdValidUpto", e.target.value)} />
                </div>
              </>
            )}
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Tender Fees</label>
              <Input type="number" value={(newBid.tenderFees as number) || ""} onChange={(e) => set("tenderFees", Number(e.target.value))} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Infracon Fees</label>
              <Input type="number" value={(newBid.infraconFees as number) || ""} onChange={(e) => set("infraconFees", Number(e.target.value))} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">ECV</label>
              <Input type="number" value={(newBid.ecv as number) || ""} onChange={(e) => set("ecv", Number(e.target.value))} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Bid Amount</label>
              <Input type="number" value={(newBid.bidAmount as number) || ""} onChange={(e) => set("bidAmount", Number(e.target.value))} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Above / Below</label>
              <Input
                readOnly
                value={formatAboveBelow(newBid.aboveBelowPercent as number)}
                className="bg-secondary/30"
                title="Auto-calculated from Bid Amount and ECV"
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Status</label>
              <Select value={newBid.status as string} onValueChange={(v) => set("status", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALLOTTED">Allotted</SelectItem>
                  <SelectItem value="NOT_ALLOTTED">Not Allotted</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <div className="sticky bottom-0 bg-card border-t border-border/40 px-5 py-3 flex gap-2 justify-end">
          <Button size="sm" variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            size="sm"
            disabled={!(newBid.nameOfWork as string) || !(newBid.workCategory as string) || !(newBid.client as string) || !(newBid.state as string) || isPending}
            onClick={onSave}
          >
            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ─── Attachment-only upload (no date field) ─── */

function AttachmentUpload({
  label,
  urlValue,
  onUrlChange,
}: {
  label: string;
  urlValue?: string | null;
  onUrlChange: (url: string | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [localUrl, setLocalUrl] = useState<string | null>(urlValue ?? null);

  useEffect(() => {
    setLocalUrl(urlValue ?? null);
  }, [urlValue]);

  const handleUpload = useCallback(async (file: File) => {
    setUploading(true);
    try {
      const result = await api.uploadFile(file);
      setLocalUrl(result.url);
      onUrlChange(result.url);
      toast.success(`${label} uploaded`);
    } catch {
      toast.error("Upload failed — try a smaller PDF or retry");
    } finally {
      setUploading(false);
    }
  }, [label, onUrlChange]);

  return (
    <div>
      <label className="text-xs text-muted-foreground mb-1 block">{label}</label>
      <input
        ref={fileRef}
        type="file"
        className="hidden"
        accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUpload(f); e.target.value = ""; }}
      />
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-9 gap-1.5"
          disabled={uploading}
          title={localUrl ? "Replace attachment" : "Upload attachment"}
          onClick={() => fileRef.current?.click()}
        >
          {uploading ? (
            <><Loader2 className="h-4 w-4 animate-spin" /> Uploading…</>
          ) : (
            <><Paperclip className="h-4 w-4" /> {localUrl ? "Replace" : "Upload"}</>
          )}
        </Button>
        {localUrl ? (
          <Button
            type="button"
            size="sm"
            variant="default"
            className="h-9 w-9 p-0 shrink-0"
            title="View attachment"
            onClick={() => openAttachment(localUrl)}
          >
            <Eye className="h-4 w-4" />
          </Button>
        ) : null}
      </div>
      {localUrl ? (
        <p className="text-[10px] text-emerald-600 mt-0.5 flex items-center gap-1">
          <Paperclip className="h-3 w-3" /> Uploaded
        </p>
      ) : uploading ? (
        <p className="text-[10px] text-muted-foreground mt-0.5">Please wait…</p>
      ) : null}
    </div>
  );
}

/* ─── Pre-Contract Form ─── */

function PreContractForm({
  preContract,
  onUpdate,
}: {
  preContract: PreContractActivityItem;
  onUpdate: (field: string, value: unknown) => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {/* Row 1: Award of Project */}
      <DateWithAttachment
        label="Award of Project / LOA Date"
        dateValue={preContract.awardOfProjectDate}
        urlValue={preContract.awardOfProjectLetterUrl}
        onDateChange={(val) => onUpdate("awardOfProjectDate", val)}
        onUrlChange={(url) => onUpdate("awardOfProjectLetterUrl", url)}
      />

      <div>
        <label className="text-xs text-muted-foreground mb-1 block">Security Deposit Type</label>
        <Select
          value={preContract.securityDepositType ?? "NONE"}
          onValueChange={(v) => onUpdate("securityDepositType", v === "NONE" ? null : v)}
        >
          <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="NONE">None</SelectItem>
            {SECURITY_DEPOSIT_TYPE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {preContract.securityDepositType && (
        <div className="col-span-1 sm:col-span-2 lg:col-span-3 rounded-xl border border-border/40 bg-secondary/10 p-4">
          <p className="text-xs font-medium text-muted-foreground mb-3">
            Details of Security Deposit — {SECURITY_DEPOSIT_TYPE_OPTIONS.find((o) => o.value === preContract.securityDepositType)?.label}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Bank</label>
              <Input
                defaultValue={preContract.sdBank}
                onBlur={(e) => { if (e.target.value !== preContract.sdBank) onUpdate("sdBank", e.target.value); }}
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Issued Date</label>
              <Input
                type="date"
                defaultValue={preContract.sdIssuedDate ? new Date(preContract.sdIssuedDate).toISOString().split("T")[0] : ""}
                onChange={(e) => onUpdate("sdIssuedDate", e.target.value || null)}
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">No.</label>
              <Input
                defaultValue={preContract.sdNumber}
                onBlur={(e) => { if (e.target.value !== preContract.sdNumber) onUpdate("sdNumber", e.target.value); }}
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Amount</label>
              <Input
                type="number"
                defaultValue={preContract.sdAmount || ""}
                onBlur={(e) => { const v = Number(e.target.value); if (v !== preContract.sdAmount) onUpdate("sdAmount", v); }}
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Date of Exp.</label>
              <Input
                type="date"
                defaultValue={preContract.sdExpiryDate ? new Date(preContract.sdExpiryDate).toISOString().split("T")[0] : ""}
                onChange={(e) => onUpdate("sdExpiryDate", e.target.value || null)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Additional Security Deposit */}
      <div>
        <label className="text-xs text-muted-foreground mb-1 block">Type of Additional Performance Security Deposit</label>
        <Select
          value={preContract.additionalSdType ?? "NONE"}
          onValueChange={(v) => onUpdate("additionalSdType", v === "NONE" ? null : v)}
        >
          <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="NONE">None</SelectItem>
            {SECURITY_DEPOSIT_TYPE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {preContract.additionalSdType && (
        <div className="col-span-1 sm:col-span-2 lg:col-span-3 rounded-xl border border-border/40 bg-secondary/10 p-4">
          <p className="text-xs font-medium text-muted-foreground mb-3">
            Details of Additional Security Deposit — {SECURITY_DEPOSIT_TYPE_OPTIONS.find((o) => o.value === preContract.additionalSdType)?.label}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Bank</label>
              <Input defaultValue={preContract.additionalSdBank} onBlur={(e) => { if (e.target.value !== preContract.additionalSdBank) onUpdate("additionalSdBank", e.target.value); }} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Issued Date</label>
              <Input type="date" defaultValue={preContract.additionalSdIssuedDate ? new Date(preContract.additionalSdIssuedDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("additionalSdIssuedDate", e.target.value || null)} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">No.</label>
              <Input defaultValue={preContract.additionalSdNumber} onBlur={(e) => { if (e.target.value !== preContract.additionalSdNumber) onUpdate("additionalSdNumber", e.target.value); }} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Amount</label>
              <Input type="number" defaultValue={preContract.additionalSdAmount || ""} onBlur={(e) => { const v = Number(e.target.value); if (v !== preContract.additionalSdAmount) onUpdate("additionalSdAmount", v); }} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Date of Exp.</label>
              <Input type="date" defaultValue={preContract.additionalSdExpiryDate ? new Date(preContract.additionalSdExpiryDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("additionalSdExpiryDate", e.target.value || null)} />
            </div>
          </div>
        </div>
      )}

      {/* Signing Agreement */}
      <DateWithAttachment
        label="Signing the Tender Agreement"
        dateValue={preContract.signingAgreementDate}
        urlValue={preContract.signingAgreementLetterUrl}
        onDateChange={(val) => onUpdate("signingAgreementDate", val)}
        onUrlChange={(url) => onUpdate("signingAgreementLetterUrl", url)}
      />

      {/* Proceeding / Work Order */}
      <DateWithAttachment
        label="Letter for Proceeding / Work Order"
        dateValue={preContract.proceedingOrderDate}
        urlValue={preContract.proceedingOrderLetterUrl}
        onDateChange={(val) => onUpdate("proceedingOrderDate", val)}
        onUrlChange={(url) => onUpdate("proceedingOrderLetterUrl", url)}
      />

      {/* PI/PL Insurance Policy Details */}
      <div className="col-span-1 sm:col-span-2 lg:col-span-3 rounded-xl border border-border/40 bg-secondary/10 p-4">
        <p className="text-xs font-medium text-muted-foreground mb-3">PI/PL Insurance Policy Details</p>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Policy No.</label>
            <Input className="w-full" defaultValue={preContract.piPlPolicyNo} onBlur={(e) => { if (e.target.value !== preContract.piPlPolicyNo) onUpdate("piPlPolicyNo", e.target.value); }} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Date</label>
            <Input className="w-full" type="date" defaultValue={preContract.piPlPolicyDate ? new Date(preContract.piPlPolicyDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("piPlPolicyDate", e.target.value || null)} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Amount</label>
            <Input className="w-full" type="number" defaultValue={preContract.piPlPolicyAmount || ""} onBlur={(e) => { const v = Number(e.target.value); if (v !== preContract.piPlPolicyAmount) onUpdate("piPlPolicyAmount", v); }} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Date of Issue</label>
            <Input className="w-full" type="date" defaultValue={preContract.piPlPolicyIssueDate ? new Date(preContract.piPlPolicyIssueDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("piPlPolicyIssueDate", e.target.value || null)} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Date of Expiry</label>
            <Input className="w-full" type="date" defaultValue={preContract.piPlPolicyExpiryDate ? new Date(preContract.piPlPolicyExpiryDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("piPlPolicyExpiryDate", e.target.value || null)} />
          </div>
          <div className="min-w-0">
            <AttachmentUpload
              label="Policy Attachment"
              urlValue={preContract.piPlPolicyLetterUrl}
              onUrlChange={(url) => onUpdate("piPlPolicyLetterUrl", url)}
            />
          </div>
        </div>
      </div>

      {/* WC Insurance Policy Details */}
      <div className="col-span-1 sm:col-span-2 lg:col-span-3 rounded-xl border border-border/40 bg-secondary/10 p-4">
        <p className="text-xs font-medium text-muted-foreground mb-3">WC Insurance Policy Details</p>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Policy No.</label>
            <Input className="w-full" defaultValue={preContract.wcPolicyNo} onBlur={(e) => { if (e.target.value !== preContract.wcPolicyNo) onUpdate("wcPolicyNo", e.target.value); }} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Date</label>
            <Input className="w-full" type="date" defaultValue={preContract.wcPolicyDate ? new Date(preContract.wcPolicyDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("wcPolicyDate", e.target.value || null)} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Amount</label>
            <Input className="w-full" type="number" defaultValue={preContract.wcPolicyAmount || ""} onBlur={(e) => { const v = Number(e.target.value); if (v !== preContract.wcPolicyAmount) onUpdate("wcPolicyAmount", v); }} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Date of Issue</label>
            <Input className="w-full" type="date" defaultValue={preContract.wcPolicyIssueDate ? new Date(preContract.wcPolicyIssueDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("wcPolicyIssueDate", e.target.value || null)} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Date of Expiry</label>
            <Input className="w-full" type="date" defaultValue={preContract.wcPolicyExpiryDate ? new Date(preContract.wcPolicyExpiryDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("wcPolicyExpiryDate", e.target.value || null)} />
          </div>
          <div className="min-w-0">
            <AttachmentUpload
              label="Policy Attachment"
              urlValue={preContract.wcPolicyLetterUrl}
              onUrlChange={(url) => onUpdate("wcPolicyLetterUrl", url)}
            />
          </div>
        </div>
      </div>

      <div className="col-span-1 sm:col-span-2 lg:col-span-3">
        <label className="text-xs text-muted-foreground mb-1 block">Remarks</label>
        <Input
          className="w-full"
          defaultValue={preContract.remarks}
          onBlur={(e) => { if (e.target.value !== preContract.remarks) onUpdate("remarks", e.target.value); }}
        />
      </div>
    </div>
  );
}

/* ─── Contract Section (table + filters + popup) ─── */

function ContractSection({ allottedBids, readOnly = false }: { allottedBids: TenderBidItem[]; readOnly?: boolean }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [wcFilter, setWcFilter] = useState("ALL");
  const [clientFilter, setClientFilter] = useState("ALL");
  const [stateFilter, setStateFilter] = useState("ALL");
  const [bidderFilter, setBidderFilter] = useState("ALL");
  const [authorityFilter, setAuthorityFilter] = useState("ALL");
  const [selectedBid, setSelectedBid] = useState<TenderBidItem | null>(null);

  const { data: contractData } = useQuery({
    queryKey: ["contract-activities"],
    queryFn: () => api.getContractActivities({ page: 1, limit: 500 }),
    staleTime: 2 * 60 * 1000,
  });

  const { data: preContractData } = useQuery({
    queryKey: ["pre-contract-activities"],
    queryFn: () => api.getPreContractActivities({ page: 1, limit: 500 }),
    staleTime: 2 * 60 * 1000,
  });

  const contractMap = useMemo(() => {
    const map = new Map<string, ContractActivityItem>();
    for (const c of contractData?.items ?? []) {
      if (c.tenderBidId) map.set(c.tenderBidId, c);
    }
    return map;
  }, [contractData]);

  const preContractMap = useMemo(() => {
    const map = new Map<string, PreContractActivityItem>();
    for (const pc of preContractData?.items ?? []) {
      if (pc.tenderBidId) map.set(pc.tenderBidId, pc);
    }
    return map;
  }, [preContractData]);

  const bidders = useMemo(() => [...new Set(allottedBids.map((b) => b.nameOfBidder).filter(Boolean))].sort(), [allottedBids]);
  const authorities = useMemo(() => [...new Set(allottedBids.map((b) => b.bidInvitingAuthority).filter(Boolean))].sort(), [allottedBids]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allottedBids.filter((bid) => {
      if (wcFilter !== "ALL" && bid.workCategory !== wcFilter) return false;
      if (clientFilter !== "ALL" && bid.client !== clientFilter) return false;
      if (stateFilter !== "ALL" && bid.state !== stateFilter) return false;
      if (bidderFilter !== "ALL" && bid.nameOfBidder !== bidderFilter) return false;
      if (authorityFilter !== "ALL" && bid.bidInvitingAuthority !== authorityFilter) return false;
      if (!q) return true;
      return [bid.nameOfWork, bid.workCategory, bid.client, bid.state, bid.nameOfBidder, bid.bidInvitingAuthority, bid.bidInvitingAuthorityAddress].join(" ").toLowerCase().includes(q);
    });
  }, [allottedBids, search, wcFilter, clientFilter, stateFilter, bidderFilter, authorityFilter]);

  const contractAmountTotals = useMemo(() => {
    return filtered.reduce(
      (acc, bid) => {
        const c = contractMap.get(bid.id);
        return {
          sdAmount: acc.sdAmount + (Number(c?.sdAmount) || 0),
          additionalSdAmount: acc.additionalSdAmount + (Number(c?.additionalSdAmount) || 0),
          woAmount: acc.woAmount + (Number(c?.woAmount) || 0),
        };
      },
      { sdAmount: 0, additionalSdAmount: 0, woAmount: 0 }
    );
  }, [filtered, contractMap]);

  const clearFilters = () => {
    setSearch("");
    setWcFilter("ALL");
    setClientFilter("ALL");
    setStateFilter("ALL");
    setBidderFilter("ALL");
    setAuthorityFilter("ALL");
  };

  const contractExportColumns: TableExportColumn<TenderBidItem>[] = useMemo(
    () => [
      { header: "Sr", value: (b) => b.srNo },
      { header: "Name of Work", value: (b) => b.nameOfWork },
      { header: "Bidder", value: (b) => b.nameOfBidder },
      { header: "Authority", value: (b) => b.bidInvitingAuthority },
      { header: "Client", value: (b) => b.client },
      { header: "State", value: (b) => b.state },
      {
        header: "SD Amount",
        value: (b) => contractMap.get(b.id)?.sdAmount ?? "",
      },
      {
        header: "Addl. SD Amount",
        value: (b) => contractMap.get(b.id)?.additionalSdAmount ?? "",
      },
      {
        header: "WO Amount",
        value: (b) => contractMap.get(b.id)?.woAmount ?? "",
      },
      {
        header: "Contract",
        value: (b) => (contractMap.has(b.id) ? "Active" : "Not Created"),
      },
    ],
    [contractMap]
  );

  if (allottedBids.length === 0) {
    return <div className="glass-panel p-10 text-center text-muted-foreground">No allotted tenders yet. Change a bid&apos;s status to &quot;Allotted&quot; to see it here.</div>;
  }

  return (
    <>
      <div className="flex justify-end gap-2 flex-wrap">
        <Badge variant="secondary" className="rounded-full">
          Showing {filtered.length} of {allottedBids.length}
        </Badge>
        <ExportButtons
          disabled={filtered.length === 0}
          onExcel={() =>
            downloadTableExcel({
              filename: `Contract-${new Date().toISOString().slice(0, 10)}`,
              sheetName: "Contract",
              title: "Tender — Contract (filtered)",
              columns: contractExportColumns,
              rows: filtered,
            })
          }
          onPdf={() =>
            downloadTablePdf({
              filename: `Contract-${new Date().toISOString().slice(0, 10)}`,
              title: "Tender — Contract",
              subtitle: "Filtered rows",
              columns: contractExportColumns,
              rows: filtered,
              landscape: true,
            })
          }
        />
      </div>
      <div className="glass-panel p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="text-xs text-muted-foreground mb-1.5 block">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Name of work, client, state, bidder..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block">Bid Inviting Authority</label>
            <Select value={authorityFilter} onValueChange={setAuthorityFilter}>
              <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All</SelectItem>
                {authorities.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block">Work Category</label>
            <Select value={wcFilter} onValueChange={setWcFilter}>
              <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All</SelectItem>
                {WORK_CATEGORY_OPTIONS.map((o) => <SelectItem key={o.code} value={o.code}>{o.code} — {o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block">Client</label>
            <Select value={clientFilter} onValueChange={setClientFilter}>
              <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All</SelectItem>
                {CLIENT_OPTIONS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block">Bidder</label>
            <Select value={bidderFilter} onValueChange={setBidderFilter}>
              <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All</SelectItem>
                {bidders.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1.5 block">State / Region</label>
            <Select value={stateFilter} onValueChange={setStateFilter}>
              <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All</SelectItem>
                {ALL_LOCATIONS.map((loc) => <SelectItem key={loc} value={loc}>{loc}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex justify-end">
          <Button size="sm" variant="ghost" className="gap-1" onClick={clearFilters}>
            <X className="h-3.5 w-3.5" /> Clear filters
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="glass-panel p-10 text-center text-muted-foreground">No allotted bids match the filters.</div>
      ) : (
        <div className="glass-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-fixed min-w-[1200px]">
              <thead>
                <tr className="text-muted-foreground border-b border-border/30">
                  <th className="text-left font-medium p-2.5 w-10">Sr</th>
                  <th className="text-left font-medium p-2.5 w-[18%]">Name of Work</th>
                  <th className="text-left font-medium p-2.5 w-[10%]">Bidder</th>
                  <th className="text-left font-medium p-2.5 w-[12%]">Authority</th>
                  <th className="text-left font-medium p-2.5 w-[12%]">Address</th>
                  <th className="text-left font-medium p-2.5 w-[9%]">Perf. SD</th>
                  <th className="text-left font-medium p-2.5 w-[10%]">SD Details</th>
                  <th className="text-left font-medium p-2.5 w-[9%]">Addl. SD</th>
                  <th className="text-left font-medium p-2.5 w-[8%]">WO / Proc.</th>
                  <th className="text-right font-medium p-2.5 w-[8%]">WO Amt</th>
                  <th className="text-left font-medium p-2.5 w-[8%]">Policies</th>
                  <th className="text-center font-medium p-2.5 w-[7%]">Contract</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((bid) => {
                  const c = contractMap.get(bid.id);
                  const sdLabel = c?.securityDepositType
                    ? SECURITY_DEPOSIT_TYPE_OPTIONS.find((o) => o.value === c.securityDepositType)?.label ?? c.securityDepositType
                    : "—";
                  const addSdLabel = c?.additionalSdType
                    ? SECURITY_DEPOSIT_TYPE_OPTIONS.find((o) => o.value === c.additionalSdType)?.label ?? c.additionalSdType
                    : "—";
                  return (
                    <tr
                      key={bid.id}
                      className="border-b border-border/20 hover:bg-secondary/20 cursor-pointer"
                      onClick={() => setSelectedBid(bid)}
                    >
                      <td className="p-2.5 align-top font-medium tabular-nums">{bid.srNo}</td>
                      <td className="p-2.5 align-top">
                        <p className="leading-snug break-words whitespace-normal">{bid.nameOfWork}</p>
                      </td>
                      <td className="p-2.5 align-top">
                        <p className="leading-snug break-words whitespace-normal">{bid.nameOfBidder || "—"}</p>
                      </td>
                      <td className="p-2.5 align-top">
                        <p className="leading-snug break-words whitespace-normal">{bid.bidInvitingAuthority || "—"}</p>
                      </td>
                      <td className="p-2.5 align-top">
                        <p className="leading-snug break-words whitespace-normal text-xs">{bid.bidInvitingAuthorityAddress || "—"}</p>
                      </td>
                      <td className="p-2.5 align-top text-xs">
                        <p className="leading-snug break-words whitespace-normal">{sdLabel}</p>
                      </td>
                      <td className="p-2.5 align-top text-xs">
                        {c?.securityDepositType ? (
                          <button
                            type="button"
                            className="text-left hover:underline leading-snug break-words whitespace-normal"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (c.sdLetterUrl) openAttachment(c.sdLetterUrl);
                            }}
                          >
                            {c.sdBank || "—"} · {formatCurrency(c.sdAmount)}
                            {c.sdExpiryDate ? ` · Exp ${formatDate(c.sdExpiryDate)}` : ""}
                          </button>
                        ) : "—"}
                      </td>
                      <td className="p-2.5 align-top text-xs">
                        {c?.additionalSdType ? (
                          <button
                            type="button"
                            className="text-left hover:underline leading-snug break-words whitespace-normal"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (c.additionalSdLetterUrl) openAttachment(c.additionalSdLetterUrl);
                            }}
                          >
                            <span className="block">{addSdLabel}</span>
                            <span className="block text-muted-foreground">{c.additionalSdBank || "—"} · {formatCurrency(c.additionalSdAmount)}</span>
                          </button>
                        ) : "—"}
                      </td>
                      <td className="p-2.5 align-top text-xs">
                        {c?.proceedingOrderDate ? (
                          <button
                            type="button"
                            className="hover:underline text-primary leading-snug"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (c.proceedingOrderLetterUrl) openAttachment(c.proceedingOrderLetterUrl);
                            }}
                          >
                            {formatDate(c.proceedingOrderDate)}
                          </button>
                        ) : "—"}
                      </td>
                      <td className="p-2.5 align-top text-right tabular-nums text-xs leading-snug">{c ? formatCurrency(c.woAmount) : "—"}</td>
                      <td className="p-2.5 align-top text-xs leading-snug">
                        <div>
                          {c?.piPlPolicyNo ? (
                            <button
                              type="button"
                              className="hover:underline text-primary break-all"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (c.piPlPolicyLetterUrl) openAttachment(c.piPlPolicyLetterUrl);
                              }}
                            >
                              PI: {c.piPlPolicyNo}
                            </button>
                          ) : <span className="text-muted-foreground">PI: —</span>}
                        </div>
                        <div className="mt-0.5">
                          {c?.wcPolicyNo ? (
                            <button
                              type="button"
                              className="hover:underline text-primary break-all"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (c.wcPolicyLetterUrl) openAttachment(c.wcPolicyLetterUrl);
                              }}
                            >
                              WC: {c.wcPolicyNo}
                            </button>
                          ) : <span className="text-muted-foreground">WC: —</span>}
                        </div>
                      </td>
                      <td className="p-2.5 align-top text-center">
                        <Badge variant={c ? "secondary" : "outline"} className="text-[10px]">
                          {c ? "Active" : "Not Created"}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-border/50 bg-secondary/30 font-semibold text-xs">
                  <td className="p-2.5" colSpan={5}>Total ({filtered.length})</td>
                  <td className="p-2.5"></td>
                  <td className="p-2.5 text-right tabular-nums">{formatCurrency(contractAmountTotals.sdAmount)}</td>
                  <td className="p-2.5 text-right tabular-nums">{formatCurrency(contractAmountTotals.additionalSdAmount)}</td>
                  <td className="p-2.5"></td>
                  <td className="p-2.5 text-right tabular-nums">{formatCurrency(contractAmountTotals.woAmount)}</td>
                  <td className="p-2.5" colSpan={2}></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {selectedBid && (
        <ContractDetailModal
          bid={selectedBid}
          readOnly={readOnly}
          contract={contractMap.get(selectedBid.id) ?? null}
          preContract={preContractMap.get(selectedBid.id) ?? null}
          onClose={() => setSelectedBid(null)}
          onRefresh={() => queryClient.invalidateQueries({ queryKey: ["contract-activities"] })}
        />
      )}
    </>
  );
}

function ContractDetailModal({
  bid,
  readOnly = false,
  contract,
  preContract,
  onClose,
  onRefresh,
}: {
  bid: TenderBidItem;
  readOnly?: boolean;
  contract: ContractActivityItem | null;
  preContract: PreContractActivityItem | null;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: tenderData } = useQuery({
    queryKey: ["tender-bids"],
    queryFn: () => api.getTenderBids({ page: 1, limit: 500 }),
    staleTime: 2 * 60 * 1000,
  });
  const tenderItems = tenderData?.items ?? [];
  const bidderOptions = useMemo(
    () => [...new Set(tenderItems.map((b) => b.nameOfBidder).filter(Boolean))].sort(),
    [tenderItems]
  );
  const authorityOptions = useMemo(
    () => [...new Set(tenderItems.map((b) => b.bidInvitingAuthority).filter(Boolean))].sort(),
    [tenderItems]
  );
  const authorityAddressOptions = useMemo(
    () => [...new Set(tenderItems.map((b) => b.bidInvitingAuthorityAddress).filter(Boolean))].sort(),
    [tenderItems]
  );

  const createMutation = useMutation({
    mutationFn: () =>
      api.createContractActivity({
        tenderBidId: bid.id,
        nameOfWork: bid.nameOfWork,
        nameOfBidder: bid.nameOfBidder,
        bidInvitingAuthority: bid.bidInvitingAuthority,
        bidInvitingAuthorityAddress: bid.bidInvitingAuthorityAddress,
        workCategory: bid.workCategory,
        client: bid.client,
        state: bid.state,
        // Prefill from pre-contract when available
        securityDepositType: preContract?.securityDepositType ?? null,
        sdBank: preContract?.sdBank,
        sdIssuedDate: preContract?.sdIssuedDate ?? null,
        sdNumber: preContract?.sdNumber,
        sdAmount: preContract?.sdAmount,
        sdExpiryDate: preContract?.sdExpiryDate ?? null,
        sdLetterUrl: preContract?.sdLetterUrl ?? null,
        additionalSdType: preContract?.additionalSdType ?? null,
        additionalSdBank: preContract?.additionalSdBank,
        additionalSdIssuedDate: preContract?.additionalSdIssuedDate ?? null,
        additionalSdNumber: preContract?.additionalSdNumber,
        additionalSdAmount: preContract?.additionalSdAmount,
        additionalSdExpiryDate: preContract?.additionalSdExpiryDate ?? null,
        additionalSdLetterUrl: preContract?.additionalSdLetterUrl ?? null,
        proceedingOrderDate: preContract?.proceedingOrderDate ?? null,
        proceedingOrderLetterUrl: preContract?.proceedingOrderLetterUrl ?? null,
        piPlPolicyNo: preContract?.piPlPolicyNo,
        piPlPolicyDate: preContract?.piPlPolicyDate ?? null,
        piPlPolicyAmount: preContract?.piPlPolicyAmount,
        piPlPolicyIssueDate: preContract?.piPlPolicyIssueDate ?? null,
        piPlPolicyExpiryDate: preContract?.piPlPolicyExpiryDate ?? null,
        piPlPolicyLetterUrl: preContract?.piPlPolicyLetterUrl ?? null,
        wcPolicyNo: preContract?.wcPolicyNo,
        wcPolicyDate: preContract?.wcPolicyDate ?? null,
        wcPolicyAmount: preContract?.wcPolicyAmount,
        wcPolicyIssueDate: preContract?.wcPolicyIssueDate ?? null,
        wcPolicyExpiryDate: preContract?.wcPolicyExpiryDate ?? null,
        wcPolicyLetterUrl: preContract?.wcPolicyLetterUrl ?? null,
      }),
    onSuccess: () => {
      toast.success("Contract activity created");
      onRefresh();
    },
    onError: (e) => toast.error(e.message),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      api.updateContractActivity(id, payload),
    onSuccess: () => {
      toast.success("Updated");
      queryClient.invalidateQueries({ queryKey: ["contract-activities"] });
    },
    onError: (e) => toast.error(e.message),
  });

  const updateBidMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.updateTenderBid(bid.id, payload as Partial<TenderBidItem>),
    onSuccess: () => {
      toast.success("Tender details updated");
      queryClient.invalidateQueries({ queryKey: ["tender-bids"] });
    },
    onError: (e) => toast.error(e.message),
  });

  const [editing, setEditing] = useState(false);
  const onBidUpdate = (field: string, value: unknown) => updateBidMutation.mutate({ [field]: value });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-6xl rounded-2xl border border-border bg-card shadow-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="shrink-0 bg-card border-b border-border/40 px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <p className="font-semibold">Contract Activity Details{readOnly ? " (read-only)" : ""}</p>
            <p className="text-xs text-muted-foreground">Sr #{bid.srNo} · {bid.client} · {bid.state || "No State"}</p>
          </div>
          <div className="flex items-center gap-2">
            {!readOnly && !editing ? (
              <Button size="sm" variant="outline" className="gap-1" onClick={() => setEditing(true)}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={onClose}><X className="h-4 w-4" /></Button>
          </div>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {!editing ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-border/40 bg-secondary/10 p-4">
                <p className="text-xs font-medium text-muted-foreground mb-3">Details from Tender</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 lg:col-span-3"><DetailField label="Name of Work" value={bid.nameOfWork} /></div>
                  <DetailField label="Name of Bidder" value={bid.nameOfBidder} />
                  <DetailField label="Bid Inviting Authority" value={bid.bidInvitingAuthority} />
                  <DetailField label="Authority Address" value={bid.bidInvitingAuthorityAddress} />
                  <DetailField label="ECV" value={formatCurrency(bid.ecv)} />
                  <DetailField label="Bid Amount" value={formatCurrency(bid.bidAmount)} />
                  <DetailField label="Above / Below" value={formatAboveBelow(bid.aboveBelowPercent)} />
                </div>
              </div>
              {contract ? (
                <div className="rounded-xl border border-border/40 bg-secondary/10 p-4">
                  <p className="text-xs font-medium text-muted-foreground mb-3">Contract Activity</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <DetailField label="Performance SD Type" value={contract.securityDepositType ? (SECURITY_DEPOSIT_TYPE_OPTIONS.find((o) => o.value === contract.securityDepositType)?.label ?? contract.securityDepositType) : ""} />
                    <DetailField label="SD Bank" value={contract.sdBank} />
                    <DetailField label="SD Amount" value={formatCurrency(contract.sdAmount)} />
                    <DetailField label="Proceeding / WO" value={formatDate(contract.proceedingOrderDate)} />
                    <DetailField label="WO Amount" value={formatCurrency(contract.woAmount)} />
                    <DetailField label="PI/PL Policy No." value={contract.piPlPolicyNo} />
                    <DetailField label="WC Policy No." value={contract.wcPolicyNo} />
                    <div className="sm:col-span-2 lg:col-span-3"><DetailField label="Remarks" value={contract.remarks} /></div>
                  </div>
                </div>
              ) : (
                <div className="text-center py-6">
                  <p className="text-muted-foreground text-sm mb-3">
                    No contract activity yet. {preContract ? "Pre-contract data will be copied automatically." : "Create to start tracking contract details."}
                  </p>
                  {!readOnly && (
                    <Button size="sm" className="gap-1.5" disabled={createMutation.isPending} onClick={() => createMutation.mutate()}>
                      {createMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                      Create Contract Activity
                    </Button>
                  )}
                </div>
              )}
            </div>
          ) : (
          <>
          <div className="rounded-xl border border-border/40 bg-secondary/10 p-4">
            <p className="text-xs font-medium text-muted-foreground mb-3">Details from Tender</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="text-xs text-muted-foreground mb-1 block">Name of Work</label>
                <Input defaultValue={bid.nameOfWork} onBlur={(e) => { if (e.target.value !== bid.nameOfWork) onBidUpdate("nameOfWork", e.target.value); }} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Name of Bidder</label>
                <CreatableSelect
                  value={bid.nameOfBidder || ""}
                  onValueChange={(v) => { if (v !== bid.nameOfBidder) onBidUpdate("nameOfBidder", v); }}
                  baseOptions={[...DEFAULT_BIDDER_OPTIONS]}
                  learnedOptions={bidderOptions}
                  storageKey={TENDER_OPTION_STORAGE_KEYS.bidders}
                  placeholder="Select bidder"
                  otherPlaceholder="Enter bidder name"
                  liveOther={false}
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Name of Bid Inviting Authority</label>
                <CreatableSelect
                  value={bid.bidInvitingAuthority || ""}
                  onValueChange={(v) => { if (v !== bid.bidInvitingAuthority) onBidUpdate("bidInvitingAuthority", v); }}
                  learnedOptions={authorityOptions}
                  storageKey={TENDER_OPTION_STORAGE_KEYS.authorities}
                  placeholder="Select authority"
                  otherPlaceholder="Enter authority name"
                  liveOther={false}
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Address of Bid Inviting Authority</label>
                <CreatableSelect
                  value={bid.bidInvitingAuthorityAddress || ""}
                  onValueChange={(v) => { if (v !== bid.bidInvitingAuthorityAddress) onBidUpdate("bidInvitingAuthorityAddress", v); }}
                  learnedOptions={authorityAddressOptions}
                  storageKey={TENDER_OPTION_STORAGE_KEYS.authorityAddresses}
                  placeholder="Select address"
                  otherPlaceholder="Enter authority address"
                  liveOther={false}
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">ECV</label>
                <Input type="number" defaultValue={bid.ecv || ""} onBlur={(e) => { const v = Number(e.target.value) || 0; if (v !== bid.ecv) onBidUpdate("ecv", v); }} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Bid Amount</label>
                <Input type="number" defaultValue={bid.bidAmount || ""} onBlur={(e) => { const v = Number(e.target.value) || 0; if (v !== bid.bidAmount) onBidUpdate("bidAmount", v); }} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Above / Below</label>
                <Input readOnly value={formatAboveBelow(bid.aboveBelowPercent)} className="bg-secondary/30" />
              </div>
            </div>
          </div>

          {!contract ? (
            <div className="text-center py-6">
              <p className="text-muted-foreground text-sm mb-3">
                No contract activity yet. {preContract ? "Pre-contract data will be copied automatically." : "Create to start tracking contract details."}
              </p>
              <Button size="sm" className="gap-1.5" disabled={createMutation.isPending} onClick={() => createMutation.mutate()}>
                {createMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Create Contract Activity
              </Button>
            </div>
          ) : (
            <ContractForm
              contract={contract}
              onUpdate={(field, value) => updateMutation.mutate({ id: contract.id, payload: { [field]: value } })}
            />
          )}
          </>
          )}
        </div>
        {editing && (
          <div className="shrink-0 bg-card border-t border-border/40 px-5 py-3 flex gap-2 justify-end">
            <Button size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={updateMutation.isPending}
              onClick={() => {
                toast.success("Contract details saved");
                setEditing(false);
              }}
            >
              {updateMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
              Save
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function ContractForm({
  contract,
  onUpdate,
}: {
  contract: ContractActivityItem;
  onUpdate: (field: string, value: unknown) => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      <div>
        <label className="text-xs text-muted-foreground mb-1 block">Type of Performance Security Deposit</label>
        <Select
          value={contract.securityDepositType ?? "NONE"}
          onValueChange={(v) => onUpdate("securityDepositType", v === "NONE" ? null : v)}
        >
          <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="NONE">None</SelectItem>
            {SECURITY_DEPOSIT_TYPE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {contract.securityDepositType && (
        <div className="col-span-1 sm:col-span-2 lg:col-span-3 rounded-xl border border-border/40 bg-secondary/10 p-4">
          <p className="text-xs font-medium text-muted-foreground mb-3">
            Details of Security Deposit — {SECURITY_DEPOSIT_TYPE_OPTIONS.find((o) => o.value === contract.securityDepositType)?.label}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Bank</label>
              <Input defaultValue={contract.sdBank} onBlur={(e) => { if (e.target.value !== contract.sdBank) onUpdate("sdBank", e.target.value); }} />
            </div>
            <DateWithAttachment
              label="Issued Date"
              dateValue={contract.sdIssuedDate}
              urlValue={contract.sdLetterUrl}
              onDateChange={(val) => onUpdate("sdIssuedDate", val)}
              onUrlChange={(url) => onUpdate("sdLetterUrl", url)}
            />
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">No.</label>
              <Input defaultValue={contract.sdNumber} onBlur={(e) => { if (e.target.value !== contract.sdNumber) onUpdate("sdNumber", e.target.value); }} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Amount</label>
              <Input type="number" defaultValue={contract.sdAmount || ""} onBlur={(e) => { const v = Number(e.target.value); if (v !== contract.sdAmount) onUpdate("sdAmount", v); }} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Date of Exp.</label>
              <Input type="date" defaultValue={contract.sdExpiryDate ? new Date(contract.sdExpiryDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("sdExpiryDate", e.target.value || null)} />
            </div>
          </div>
        </div>
      )}

      <div>
        <label className="text-xs text-muted-foreground mb-1 block">Type of Additional Performance Security Deposit</label>
        <Select
          value={contract.additionalSdType ?? "NONE"}
          onValueChange={(v) => onUpdate("additionalSdType", v === "NONE" ? null : v)}
        >
          <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="NONE">None</SelectItem>
            {SECURITY_DEPOSIT_TYPE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {contract.additionalSdType && (
        <div className="col-span-1 sm:col-span-2 lg:col-span-3 rounded-xl border border-border/40 bg-secondary/10 p-4">
          <p className="text-xs font-medium text-muted-foreground mb-3">
            Details of Additional Security Deposit — {SECURITY_DEPOSIT_TYPE_OPTIONS.find((o) => o.value === contract.additionalSdType)?.label}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Bank</label>
              <Input defaultValue={contract.additionalSdBank} onBlur={(e) => { if (e.target.value !== contract.additionalSdBank) onUpdate("additionalSdBank", e.target.value); }} />
            </div>
            <DateWithAttachment
              label="Issued Date"
              dateValue={contract.additionalSdIssuedDate}
              urlValue={contract.additionalSdLetterUrl}
              onDateChange={(val) => onUpdate("additionalSdIssuedDate", val)}
              onUrlChange={(url) => onUpdate("additionalSdLetterUrl", url)}
            />
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">No.</label>
              <Input defaultValue={contract.additionalSdNumber} onBlur={(e) => { if (e.target.value !== contract.additionalSdNumber) onUpdate("additionalSdNumber", e.target.value); }} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Amount</label>
              <Input type="number" defaultValue={contract.additionalSdAmount || ""} onBlur={(e) => { const v = Number(e.target.value); if (v !== contract.additionalSdAmount) onUpdate("additionalSdAmount", v); }} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Date of Exp.</label>
              <Input type="date" defaultValue={contract.additionalSdExpiryDate ? new Date(contract.additionalSdExpiryDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("additionalSdExpiryDate", e.target.value || null)} />
            </div>
          </div>
        </div>
      )}

      <DateWithAttachment
        label="Letter for Proceeding / Work Order"
        dateValue={contract.proceedingOrderDate}
        urlValue={contract.proceedingOrderLetterUrl}
        onDateChange={(val) => onUpdate("proceedingOrderDate", val)}
        onUrlChange={(url) => onUpdate("proceedingOrderLetterUrl", url)}
      />

      <div>
        <label className="text-xs text-muted-foreground mb-1 block">WO Amount (BOQ Amount)</label>
        <Input type="number" defaultValue={contract.woAmount || ""} onBlur={(e) => { const v = Number(e.target.value); if (v !== contract.woAmount) onUpdate("woAmount", v); }} />
      </div>

      <div className="col-span-1 sm:col-span-2 lg:col-span-3 rounded-xl border border-border/40 bg-secondary/10 p-4">
        <p className="text-xs font-medium text-muted-foreground mb-3">PI/PL Insurance Policy Details</p>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Policy No.</label>
            <Input className="w-full" defaultValue={contract.piPlPolicyNo} onBlur={(e) => { if (e.target.value !== contract.piPlPolicyNo) onUpdate("piPlPolicyNo", e.target.value); }} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Date</label>
            <Input className="w-full" type="date" defaultValue={contract.piPlPolicyDate ? new Date(contract.piPlPolicyDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("piPlPolicyDate", e.target.value || null)} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Amount</label>
            <Input className="w-full" type="number" defaultValue={contract.piPlPolicyAmount || ""} onBlur={(e) => { const v = Number(e.target.value); if (v !== contract.piPlPolicyAmount) onUpdate("piPlPolicyAmount", v); }} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Date of Issue</label>
            <Input className="w-full" type="date" defaultValue={contract.piPlPolicyIssueDate ? new Date(contract.piPlPolicyIssueDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("piPlPolicyIssueDate", e.target.value || null)} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Date of Expiry</label>
            <Input className="w-full" type="date" defaultValue={contract.piPlPolicyExpiryDate ? new Date(contract.piPlPolicyExpiryDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("piPlPolicyExpiryDate", e.target.value || null)} />
          </div>
          <div className="min-w-0">
            <AttachmentUpload
              label="Policy Attachment"
              urlValue={contract.piPlPolicyLetterUrl}
              onUrlChange={(url) => onUpdate("piPlPolicyLetterUrl", url)}
            />
          </div>
        </div>
      </div>

      <div className="col-span-1 sm:col-span-2 lg:col-span-3 rounded-xl border border-border/40 bg-secondary/10 p-4">
        <p className="text-xs font-medium text-muted-foreground mb-3">WC Insurance Policy Details</p>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Policy No.</label>
            <Input className="w-full" defaultValue={contract.wcPolicyNo} onBlur={(e) => { if (e.target.value !== contract.wcPolicyNo) onUpdate("wcPolicyNo", e.target.value); }} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Date</label>
            <Input className="w-full" type="date" defaultValue={contract.wcPolicyDate ? new Date(contract.wcPolicyDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("wcPolicyDate", e.target.value || null)} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Amount</label>
            <Input className="w-full" type="number" defaultValue={contract.wcPolicyAmount || ""} onBlur={(e) => { const v = Number(e.target.value); if (v !== contract.wcPolicyAmount) onUpdate("wcPolicyAmount", v); }} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Date of Issue</label>
            <Input className="w-full" type="date" defaultValue={contract.wcPolicyIssueDate ? new Date(contract.wcPolicyIssueDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("wcPolicyIssueDate", e.target.value || null)} />
          </div>
          <div className="min-w-0">
            <label className="text-xs text-muted-foreground mb-1 block">Date of Expiry</label>
            <Input className="w-full" type="date" defaultValue={contract.wcPolicyExpiryDate ? new Date(contract.wcPolicyExpiryDate).toISOString().split("T")[0] : ""} onChange={(e) => onUpdate("wcPolicyExpiryDate", e.target.value || null)} />
          </div>
          <div className="min-w-0">
            <AttachmentUpload
              label="Policy Attachment"
              urlValue={contract.wcPolicyLetterUrl}
              onUrlChange={(url) => onUpdate("wcPolicyLetterUrl", url)}
            />
          </div>
        </div>
      </div>

      <div className="col-span-1 sm:col-span-2 lg:col-span-3">
        <label className="text-xs text-muted-foreground mb-1 block">Remarks</label>
        <Input className="w-full" defaultValue={contract.remarks} onBlur={(e) => { if (e.target.value !== contract.remarks) onUpdate("remarks", e.target.value); }} />
      </div>
    </div>
  );
}
