import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AttachmentField, cleanScope, cleanTerms, Field, MoreButton, NumberInput, PaymentEditor, ScopeEditor, Section, TermsEditor } from "@/components/quotation/QuotationFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import type { QuotationItem, QuotationWorkOrderPayload } from "@/lib/domain";
import { formatRs, gstOf, workOrderDraft } from "@/lib/quotation";

/** The final figures: from the client's letter for our quotation, or for the letter we give a vendor. */
export function WorkOrderDialog({ quotation, readOnly = false, onClose }: { quotation: QuotationItem; readOnly?: boolean; onClose: () => void }) {
  const ours = quotation.direction === "OUTGOING";
  const queryClient = useQueryClient();
  const [form, setForm] = useState<QuotationWorkOrderPayload>(() => workOrderDraft(quotation));
  const set = (patch: Partial<QuotationWorkOrderPayload>) => setForm((prev) => ({ ...prev, ...patch }));

  const { data: next } = useQuery({
    queryKey: ["next-quotation-number", "work-order", quotation.workCategory, form.orderDate],
    queryFn: () => api.getNextQuotationNumber({ direction: "INCOMING", companyCode: "G", workCategory: quotation.workCategory, date: form.orderDate }),
    enabled: !ours && !quotation.workOrder && Boolean(form.orderDate)
  });
  const orderNo = form.orderNo || next?.number || "";
  const [showAll, setShowAll] = useState(readOnly);
  const gst = gstOf(form.amount, form.gstPercent);
  const difference = form.amount - quotation.amount;

  const save = useMutation({
    mutationFn: () =>
      api.saveQuotationWorkOrder(quotation.id, { ...form, orderNo, scope: cleanScope(form.scope), terms: cleanTerms(form.terms) }),
    onSuccess: () => {
      toast.success(ours ? "Work order saved" : "Work order saved. Download the letter from the list.");
      void queryClient.invalidateQueries({ queryKey: ["quotations"] });
      void queryClient.invalidateQueries({ queryKey: ["next-quotation-number"] });
      onClose();
    },
    onError: (error) => toast.error(error.message)
  });

  const submit = () => {
    if (!orderNo.trim()) return toast.error("Enter the Work Order No.");
    if (!form.orderDate) return toast.error("Enter the date");
    if (form.amount <= 0) return toast.error("Enter the work order amount");
    if (form.terms.payment.some((s) => s.value && !s.description.trim())) {
      setShowAll(true);
      return toast.error("Write what each payment stage is for");
    }
    save.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[92vh] w-[96vw] max-w-5xl flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border/40 px-5 py-4">
          <DialogTitle>{ours ? "Work Order from Client" : "Work Order to Vendor"}</DialogTitle>
          <DialogDescription>
            {quotation.partyName} · Quotation {quotation.quotationNo} · quoted ₹ {formatRs(quotation.amount)}
          </DialogDescription>
        </DialogHeader>
        {/* The div scrolls: browsers do not scroll a fieldset inside a flex box. */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <fieldset disabled={readOnly} className="min-w-0 space-y-4">
          <Section title={ours ? "As per the client's letter" : "Our letter to the vendor"}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Letter">
                <Select value={form.type} onValueChange={(type) => set({ type: type as QuotationWorkOrderPayload["type"] })}>
                  <SelectTrigger aria-label="Letter"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="WORK_ORDER">Work Order</SelectItem>
                    <SelectItem value="LOI">Letter of Intent (LOI)</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Work Order / LOI No."><Input value={orderNo} onChange={(e) => set({ orderNo: e.target.value })} /></Field>
              <Field label="Date"><Input type="date" value={form.orderDate} onChange={(e) => set({ orderDate: e.target.value })} /></Field>
              <Field label="Final Amount (before GST)"><NumberInput label="Final Amount (before GST)" value={form.amount} onChange={(amount) => set({ amount })} /></Field>
              <Field label="GST %"><NumberInput label="GST %" value={form.gstPercent} onChange={(gstPercent) => set({ gstPercent })} /></Field>
              <p className="self-end text-sm tabular-nums">
                GST ₹ {formatRs(gst)} · <strong>Total ₹ {formatRs(form.amount + gst)}</strong>
                {difference !== 0 ? (
                  <span className="block text-muted-foreground">
                    ₹ {formatRs(Math.abs(difference))} {difference > 0 ? "more" : "less"} than quoted
                  </span>
                ) : null}
              </p>
            </div>
            <AttachmentField label={ours ? "Client's letter" : "Signed copy"} value={form.letterUrl} onChange={(letterUrl) => set({ letterUrl })} />
          </Section>
          {!readOnly ? <MoreButton open={showAll} label="More details: payment terms, scope, conditions (same as the quotation)" onClick={() => setShowAll(!showAll)} /> : null}
          {showAll ? <>
          <Section title="Final Payment Terms">
            <PaymentEditor value={form.terms.payment} amount={form.amount} onChange={(payment) => set({ terms: { ...form.terms, payment } })} />
          </Section>
          <Section title="Final Scope of Services"><ScopeEditor value={form.scope} onChange={(scope) => set({ scope })} /></Section>
          <Section title="Terms & Conditions">
            <TermsEditor value={form.terms} validityLabel="Other Terms" onChange={(terms) => set({ terms })} />
            <Field label="Remarks (not printed)"><Input value={form.remarks} onChange={(e) => set({ remarks: e.target.value })} /></Field>
          </Section>
          </> : null}
        </fieldset>
        </div>
        <div className="flex justify-end gap-2 border-t border-border/40 px-5 py-3">
          <Button variant="outline" onClick={onClose}>{readOnly ? "Close" : "Cancel"}</Button>
          {!readOnly ? (
            <Button disabled={save.isPending} onClick={submit}>
              {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null} Save Work Order
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
