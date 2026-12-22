import { useEffect, useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSaveBillDetails } from "@/hooks/useSaveBillDetails";
import { billGstNumber, billToText } from "@/lib/detailed-bill";
import {
  buildDetailedBillPdf,
  downloadDetailedBillPdf,
} from "@/lib/detailed-bill-pdf";
import type {
  BillingContract,
  FinancialProjectSummary,
  ProjectBillingEntry,
} from "@/lib/domain";

/** Shows the bill as it will print, with its name and address editable, before it is downloaded. */
export function BillPreviewDialog({
  entry,
  contract,
  previous,
  project,
  onClose,
}: {
  entry: ProjectBillingEntry;
  contract: BillingContract;
  previous: ProjectBillingEntry[];
  project: FinancialProjectSummary;
  onClose: () => void;
}) {
  const [billTo, setBillTo] = useState(() => billToText(project));
  const [gstNumber, setGstNumber] = useState(() => billGstNumber(project));
  const [previewUrl, setPreviewUrl] = useState("");
  const save = useSaveBillDetails(project.id);
  const changed =
    billTo.trim() !== billToText(project) ||
    gstNumber.trim() !== billGstNumber(project);
  const shown = { ...project, billTo, billGstNumber: gstNumber };

  useEffect(() => {
    let url = "";
    // Redrawn shortly after typing stops, not on every key.
    const timer = setTimeout(() => {
      const doc = buildDetailedBillPdf({
        entry,
        contract,
        previous,
        project: shown,
      });
      url = URL.createObjectURL(doc.output("blob"));
      setPreviewUrl(url);
    }, 400);
    return () => {
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
    // The bill itself can't change while this is open, only the address and GST No.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [billTo, gstNumber]);

  const download = async (format: "pdf" | "excel") => {
    // The downloaded bill and the saved address must never differ.
    if (changed) {
      try {
        await save.mutateAsync({
          billTo: billTo.trim(),
          gstNumber: gstNumber.trim(),
        });
      } catch {
        return;
      }
    }
    const params = { entry, contract, previous, project: shown };
    try {
      if (format === "pdf") return downloadDetailedBillPdf(params);
      // Loaded only when needed: the Excel library is large and most visits never use it.
      const { downloadDetailedBillExcel } =
        await import("@/lib/detailed-bill-excel");
      downloadDetailedBillExcel(params);
    } catch {
      toast.error("Could not make the file. Refresh the page and try again.");
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-6xl max-h-[95vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Preview — {entry.raBillNo || entry.billNo || "RA Bill"}
          </DialogTitle>
          <DialogDescription>
            Check the bill and correct the name and address before downloading
            it.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 lg:grid-cols-[18rem_1fr] gap-4">
          <div className="space-y-3">
            <label className="block text-xs text-muted-foreground space-y-1">
              <span>To (name and address)</span>
              <textarea
                rows={7}
                maxLength={1000}
                className="w-full px-3 py-2 rounded-xl bg-secondary/50 border border-border/50 text-sm text-foreground"
                value={billTo}
                onChange={(e) => setBillTo(e.target.value)}
              />
              <span className="block">Each line prints as typed.</span>
            </label>
            <label className="block text-xs text-muted-foreground space-y-1">
              <span>Our GST No.</span>
              <input
                maxLength={30}
                className="w-full px-3 py-2 rounded-xl bg-secondary/50 border border-border/50 text-sm text-foreground"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value)}
              />
              <span className="block">
                A change is saved for all bills of this project when you
                download.
              </span>
            </label>
          </div>
          {previewUrl ? (
            <iframe
              title="Bill preview"
              src={`${previewUrl}#toolbar=0`}
              className="w-full h-[65vh] rounded-xl border border-border/40 bg-white"
            />
          ) : (
            <p className="text-sm text-muted-foreground p-6">
              Preparing the preview...
            </p>
          )}
        </div>
        <DialogFooter className="items-center gap-2">
          <p className="text-xs text-muted-foreground mr-auto">
            The Excel file has the same name, address and figures.
          </p>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button
            variant="outline"
            className="gap-1.5"
            disabled={save.isPending}
            onClick={() => void download("excel")}
          >
            <FileSpreadsheet className="h-4 w-4" /> Download Excel
          </Button>
          <Button
            className="gap-1.5"
            disabled={save.isPending}
            onClick={() => void download("pdf")}
          >
            <Download className="h-4 w-4" /> Download PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
