import { useMemo, useState } from "react";
import { useUrlTab } from "@/hooks/useUrlTab";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Download, Eye, FileText, Loader2, Pencil, Plus, Search, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageWrapper } from "@/components/PageWrapper";
import { DesignEstimates } from "@/components/quotation/DesignEstimates";
import { QuotationFormDialog } from "@/components/quotation/QuotationFormDialog";
import { StandardFormats } from "@/components/quotation/StandardFormats";
import { WorkOrderDialog } from "@/components/quotation/WorkOrderDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { DesignEstimateItem } from "@/lib/design-estimate";
import type { QuotationDirection, QuotationItem, QuotationPayload, QuotationStatus } from "@/lib/domain";
import { formatDay, formatRs, statusLabel } from "@/lib/quotation";
import { downloadQuotationPdf, downloadVendorWorkOrderPdf } from "@/lib/quotation-pdf";

const TABS: Array<{ value: QuotationDirection; label: string; hint: string }> = [
  { value: "OUTGOING", label: "Our Quotations", hint: "We quote, the client gives us the work order, then it goes to Admin for the project number." },
  { value: "INCOMING", label: "Vendor Quotations", hint: "A vendor quotes for a service we outsource, and we give the work order from Geo Designs." }
];

const STATUS_COLOR: Record<QuotationStatus, string> = {
  DRAFT: "bg-secondary text-foreground",
  SENT: "bg-blue-500/15 text-blue-500",
  WON: "bg-emerald-500/15 text-emerald-500",
  LOST: "bg-red-500/15 text-red-500"
};

/** The page title of a login for one service. */
const SERVICE_TITLE: Record<string, string> = { DD: "Detailed Design Quotation", FH: "Field Highway Testing Quotation" };

type Open = { kind: "quotation" | "workOrder"; quotation: QuotationItem | null; initial?: Partial<QuotationPayload> } | null;

export default function QuotationDashboard({ readOnly = false }: { readOnly?: boolean }) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  // A login for one service (e.g. the Detailed Design login) sees and makes only that service's quotations.
  const lockedCategory = user?.role === "QUOTATION" ? user.quotationCategory || null : null;
  const canEstimate = !lockedCategory || lockedCategory === "DD";
  const [direction, setDirection] = useUrlTab<QuotationDirection>("OUTGOING");
  const [view, setView] = useState<"list" | "formats" | "estimates">("list");
  const showFormats = view === "formats";
  const showEstimates = view === "estimates";
  const setShowFormats = (on: boolean) => setView(on ? "formats" : "list");

  /** The quotation form, filled from a Detailed Design estimate. */
  const makeQuotation = (e: DesignEstimateItem) => {
    setView("list");
    setDirection("OUTGOING");
    setOpen({
      kind: "quotation",
      quotation: null,
      initial: {
        workCategory: "DD",
        nameOfWork: e.nameOfWork,
        partyName: e.partyName,
        partyAddress: e.partyAddress,
        department: e.department,
        state: e.state,
        projectLengthKm: e.lengthKm,
        fees: [{ description: "", amount: e.quotedFee }],
        designEstimateId: e.id
      }
    });
  };
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<QuotationStatus | "ALL">("ALL");
  const [open, setOpen] = useState<Open>(null);
  const ours = direction === "OUTGOING";

  const { data: items = [], isLoading, error } = useQuery({ queryKey: ["quotations", direction], queryFn: () => api.getQuotations(direction) });

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (item) =>
        (status === "ALL" || item.status === status) &&
        [item.quotationNo, item.partyName, item.nameOfWork, item.department, item.workOrder?.orderNo ?? "", item.workOrder?.linkedProject?.projectNumber ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(q)
    );
  }, [items, search, status]);

  const totals = rows.reduce((sum, r) => ({ quoted: sum.quoted + r.amount, ordered: sum.ordered + (r.workOrder?.amount ?? 0) }), { quoted: 0, ordered: 0 });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["quotations"] });
  const sendToAdmin = useMutation({
    mutationFn: (id: string) => api.sendQuotationToAdmin(id),
    onSuccess: () => {
      toast.success("Sent to Admin. The project number will show here once Admin gives it.");
      void refresh();
    },
    onError: (e) => toast.error(e.message)
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteQuotation(id),
    onSuccess: () => {
      toast.success("Quotation deleted");
      void refresh();
    },
    onError: (e) => toast.error(e.message)
  });

  const download = async (build: () => Promise<unknown>) => {
    try {
      await build();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not make the PDF");
    }
  };

  return (
    <PageWrapper className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{(lockedCategory && SERVICE_TITLE[lockedCategory]) || "Quotation"}</h1>
          <p className="text-sm text-muted-foreground">
            {showFormats
              ? "The standard quotation of each service. Choosing the service in New Quotation fills in its scope and terms."
              : showEstimates
                ? "Enter a project's details and check the rates: the fee is worked out, and the quotation is made from it."
                : TABS.find((t) => t.value === direction)?.hint}
          </p>
        </div>
        {!readOnly && view === "list" ? (
          <Button className="gap-2" onClick={() => setOpen({ kind: "quotation", quotation: null })}>
            <Plus className="h-4 w-4" /> {ours ? "New Quotation" : "Add Vendor Quotation"}
          </Button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        {canEstimate ? (
          <Button variant={showEstimates ? "default" : "outline"} aria-pressed={showEstimates} onClick={() => setView("estimates")}>
            Detailed Design Estimates
          </Button>
        ) : null}
        {TABS.map((tab) => (
          <Button
            key={tab.value}
            variant={view === "list" && direction === tab.value ? "default" : "outline"}
            aria-pressed={view === "list" && direction === tab.value}
            onClick={() => {
              setShowFormats(false);
              setDirection(tab.value);
              setStatus("ALL");
            }}
          >
            {tab.label}
          </Button>
        ))}
        <Button variant={showFormats ? "default" : "outline"} aria-pressed={showFormats} onClick={() => setShowFormats(true)}>Standard Formats</Button>
      </div>

      {showFormats ? <StandardFormats readOnly={readOnly} /> : showEstimates ? <DesignEstimates readOnly={readOnly} onMakeQuotation={makeQuotation} /> : <>
      <div className="glass-panel flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" aria-label="Search" placeholder={`Number, ${ours ? "client" : "vendor"}, name of work...`} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={status} onValueChange={(v) => setStatus(v as QuotationStatus | "ALL")}>
          <SelectTrigger className="w-52" aria-label="Status filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All statuses</SelectItem>
            {(ours ? (["DRAFT", "SENT", "WON", "LOST"] as const) : (["SENT", "WON", "LOST"] as const)).map((s) => (
              <SelectItem key={s} value={s}>{statusLabel(direction, s)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="glass-panel overflow-x-auto">
        <table className="w-full min-w-[1080px] text-sm">
          <thead>
            <tr className="border-b border-border/50 text-left text-muted-foreground">
              <th className="p-3 font-medium">Quotation No. / Date</th>
              <th className="p-3 font-medium">{ours ? "Client" : "Vendor"}</th>
              <th className="p-3 font-medium">Name of Work</th>
              <th className="p-3 text-right font-medium">Quoted (₹)</th>
              <th className="p-3 text-right font-medium">Work Order (₹)</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((q) => (
              <tr key={q.id} className="border-b border-border/30 align-top">
                <td className="p-3">
                  <p className="font-medium">{q.quotationNo}</p>
                  <p className="text-xs text-muted-foreground">{formatDay(q.quotationDate)} · {q.workCategory}</p>
                </td>
                <td className="p-3">{q.partyName}</td>
                <td className="max-w-[320px] p-3">
                  <p className="line-clamp-3" title={q.nameOfWork}>{q.nameOfWork}</p>
                  {q.department ? <p className="text-xs text-muted-foreground">{q.department}</p> : null}
                </td>
                <td className="p-3 text-right tabular-nums">{formatRs(q.amount)}</td>
                <td className="p-3 text-right tabular-nums">
                  {q.workOrder ? (
                    <>
                      <p>{formatRs(q.workOrder.amount)}</p>
                      <p className="text-xs text-muted-foreground">{q.workOrder.orderNo}</p>
                      <p className="text-xs text-muted-foreground">{formatDay(q.workOrder.orderDate)}</p>
                    </>
                  ) : "—"}
                </td>
                <td className="p-3">
                  <Badge className={STATUS_COLOR[q.status]} variant="secondary">{statusLabel(direction, q.status)}</Badge>
                  {q.workOrder?.linkedProject ? (
                    <p className="mt-1 text-xs">{q.workOrder.linkedProject.projectNumber || "With Admin, number pending"}</p>
                  ) : null}
                </td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="outline" className="gap-1" onClick={() => setOpen({ kind: "quotation", quotation: q })}>
                      {readOnly ? <Eye className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />} {readOnly ? "View" : "Edit"}
                    </Button>
                    {ours ? (
                      <Button size="sm" variant="outline" className="gap-1" onClick={() => download(() => downloadQuotationPdf(q))}>
                        <Download className="h-3.5 w-3.5" /> Quotation PDF
                      </Button>
                    ) : null}
                    {q.workOrder || !readOnly ? (
                      <Button size="sm" variant="outline" className="gap-1" onClick={() => setOpen({ kind: "workOrder", quotation: q })}>
                        <ClipboardList className="h-3.5 w-3.5" /> {q.workOrder ? "Work Order" : ours ? "Enter Work Order" : "Give Work Order"}
                      </Button>
                    ) : null}
                    {!ours && q.workOrder ? (
                      <Button size="sm" className="gap-1" onClick={() => download(() => downloadVendorWorkOrderPdf(q))}>
                        <FileText className="h-3.5 w-3.5" /> Work Order Letter
                      </Button>
                    ) : null}
                    {ours && !readOnly && q.workOrder && !q.workOrder.linkedProjectId ? (
                      <Button size="sm" className="gap-1" disabled={sendToAdmin.isPending} onClick={() => sendToAdmin.mutate(q.id)}>
                        <Send className="h-3.5 w-3.5" /> Send to Admin
                      </Button>
                    ) : null}
                    {!readOnly && !q.workOrder?.linkedProjectId ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        aria-label={`Delete ${q.quotationNo}`}
                        disabled={remove.isPending}
                        onClick={() => window.confirm(`Delete quotation ${q.quotationNo}${q.workOrder ? " and its work order" : ""}?`) && remove.mutate(q.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-10 text-center text-muted-foreground">
                  {isLoading ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : error ? error.message : items.length ? "Nothing matches the search." : "No quotations yet."}
                </td>
              </tr>
            ) : null}
          </tbody>
          {rows.length > 0 ? (
            <tfoot>
              <tr className="font-semibold">
                <td className="p-3" colSpan={3}>Total ({rows.length})</td>
                <td className="p-3 text-right tabular-nums">{formatRs(totals.quoted)}</td>
                <td className="p-3 text-right tabular-nums">{formatRs(totals.ordered)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      </>}

      {open?.kind === "quotation" ? (
        <QuotationFormDialog direction={direction} quotation={open.quotation} readOnly={readOnly} onClose={() => setOpen(null)} initial={open.initial} lockedCategory={lockedCategory} />
      ) : null}
      {open?.kind === "workOrder" && open.quotation ? (
        <WorkOrderDialog quotation={open.quotation} readOnly={readOnly} onClose={() => setOpen(null)} />
      ) : null}
    </PageWrapper>
  );
}
