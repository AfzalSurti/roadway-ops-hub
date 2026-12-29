import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { LocationCombobox } from "@/components/LocationCombobox";
import { FieldTests } from "@/components/quotation/FieldTests";
import { AttachmentField, cleanScope, cleanTerms, Field, MoreButton, NumberInput, PaymentEditor, RemoveButton, ScopeEditor, Section, TermsEditor } from "@/components/quotation/QuotationFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { resolveAttachmentUrl } from "@/lib/attachments";
import { CLIENT_OPTIONS, WORK_CATEGORY_OPTIONS, type QuotationDirection, type QuotationItem, type QuotationPayload, type QuotationStatus } from "@/lib/domain";
import { builtInStandard, DD_SCOPE, emptyQuotation, feesTotal, formatRs, gstOf, isDetailedDesign, isFieldTesting, QUOTATION_COMPANIES, serviceName, STANDARD_CONTACTS, STANDARD_TAXES, statusLabel, subjectOf } from "@/lib/quotation";

function toForm(q: QuotationItem): QuotationPayload {
  const { id: _id, amount: _amount, workOrder: _workOrder, designEstimate, ...rest } = q;
  return { ...rest, quotationDate: q.quotationDate.slice(0, 10), designEstimateId: designEstimate?.id ?? null };
}

export function QuotationFormDialog({ direction, quotation, readOnly = false, onClose, initial, lockedCategory }: {
  direction: QuotationDirection;
  /** null = a new one */
  quotation: QuotationItem | null;
  readOnly?: boolean;
  onClose: () => void;
  /** A new quotation's details filled in from elsewhere (a Detailed Design estimate). */
  initial?: Partial<QuotationPayload>;
  /** The only service this login works on. */
  lockedCategory?: string | null;
}) {
  const ours = direction === "OUTGOING";
  const party = ours ? "Client" : "Vendor";
  const queryClient = useQueryClient();
  const [form, setForm] = useState<QuotationPayload>(() =>
    quotation ? toForm(quotation) : { ...emptyQuotation(direction, lockedCategory || undefined), ...initial }
  );
  const set = (patch: Partial<QuotationPayload>) => setForm((prev) => ({ ...prev, ...patch }));

  const { data: bids = [] } = useQuery({ queryKey: ["quotation-tender-bids"], queryFn: () => api.getQuotationTenderBids(), enabled: !readOnly });
  const { data: next } = useQuery({
    queryKey: ["next-quotation-number", form.companyCode, form.workCategory, form.quotationDate],
    queryFn: () =>
      api.getNextQuotationNumber({ direction, companyCode: form.companyCode, workCategory: form.workCategory, date: form.quotationDate }),
    enabled: ours && !quotation && Boolean(form.quotationDate)
  });
  // Until a number is typed, the next one in our series is used. A vendor has their own number.
  const quotationNo = form.quotationNo || (ours && next?.number) || "";

  // Our new quotation starts from the standard format of its service.
  const usesStandard = ours && !readOnly;
  const { data: formats } = useQuery({ queryKey: ["quotation-formats"], queryFn: () => api.getQuotationFormats(), enabled: usesStandard });
  const format = formats?.find((f) => f.workCategory === form.workCategory);
  const standard = useMemo(
    () => (format ? { scope: format.scope, terms: { taxes: STANDARD_TAXES, contacts: STANDARD_CONTACTS, ...format.terms } } : builtInStandard(form.workCategory)),
    [format, form.workCategory]
  );
  // Field Highway Testing quotes ticked tests, each with its qty and rate.
  const fieldTests = ours && isFieldTesting(form.workCategory);
  // What was last filled in by itself; null for a saved quotation, which is never changed by itself.
  const [filled, setFilled] = useState(quotation ? null : { scope: form.scope, terms: form.terms });
  useEffect(() => {
    // A scope or terms changed by hand are kept; the button below replaces them.
    if (!usesStandard || !filled || filled === standard || form.scope !== filled.scope || form.terms !== filled.terms) return;
    setFilled(standard);
    setForm((prev) => ({ ...prev, ...standard }));
  }, [usesStandard, standard, filled, form.scope, form.terms]);
  const hasStandard = JSON.stringify([form.scope, form.terms]) === JSON.stringify([standard.scope, standard.terms]);

  // Made from an estimate: the terms show at once, to be checked for the project.
  const [showAll, setShowAll] = useState(readOnly || Boolean(initial?.designEstimateId));
  const [tried, setTried] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const amount = feesTotal(form.fees);
  const gst = gstOf(amount, form.gstPercent);
  const bidLabel = (bid: { srNo: number; nameOfWork: string }) => `${bid.srNo}. ${bid.nameOfWork}`;
  const selectedBid = bids.find((bid) => bid.id === form.tenderBidId);

  const pickBid = (label: string) => {
    const bid = bids.find((b) => bidLabel(b) === label);
    if (!bid) return set({ tenderBidId: null });
    set({
      tenderBidId: bid.id,
      nameOfWork: bid.nameOfWork,
      workCategory: bid.workCategory,
      department: bid.client,
      state: bid.state,
      projectLengthKm: bid.projectLengthKm
    });
  };

  const save = useMutation({
    mutationFn: () =>
      api.saveQuotation(quotation?.id ?? null, {
        ...form,
        quotationNo,
        // The server sets "won" by itself, from the work order.
        status: form.status === "WON" ? "SENT" : form.status,
        fees: form.fees.map((fee) => ({ ...fee, description: fee.description.trim() || subjectOf(form) })),
        scope: cleanScope(form.scope),
        terms: cleanTerms(form.terms)
      }),
    onSuccess: () => {
      toast.success("Quotation saved");
      void queryClient.invalidateQueries({ queryKey: ["quotations"] });
      void queryClient.invalidateQueries({ queryKey: ["design-estimates"] });
      void queryClient.invalidateQueries({ queryKey: ["next-quotation-number"] });
      onClose();
    },
    onError: (error) => toast.error(error.message)
  });

  const problems = {
    nameOfWork: !form.nameOfWork.trim() && "Enter the name of work",
    partyName: !form.partyName.trim() && `Enter the ${party.toLowerCase()} name`,
    amount: amount <= 0 && "Enter the amount, e.g. 15,00,000",
    quotationNo: !quotationNo.trim() && "Enter the Quotation No.",
    quotationDate: !form.quotationDate && "Enter the date"
  };
  // Shown in red under each box once Save is pressed.
  const missing: Partial<typeof problems> = tried ? problems : {};

  const submit = () => {
    setTried(true);
    const problem = Object.values(problems).find(Boolean);
    if (problem) {
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
      return toast.error(problem);
    }
    if (form.terms.payment.some((s) => s.value && !s.description.trim())) {
      setShowAll(true);
      return toast.error("Write what each payment stage is for");
    }
    save.mutate();
  };

  // Departments saved from an older list still show.
  const departments = Array.from(new Set([...CLIENT_OPTIONS, form.department].filter(Boolean)));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[92vh] w-[96vw] max-w-5xl flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border/40 px-5 py-4">
          <DialogTitle>{quotation ? quotation.quotationNo : ours ? "New Quotation to Client" : "Add Vendor Quotation"}</DialogTitle>
          <DialogDescription>
            {ours ? "Our quotation. Fill the main details; the scope and terms come from the standard format of the service." : "A quotation a vendor gave us for a service we outsource."}
          </DialogDescription>
        </DialogHeader>
        {/* The div scrolls: browsers do not scroll a fieldset inside a flex box. */}
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto p-5">
        <fieldset disabled={readOnly} className="min-w-0 space-y-4">
          <Section title="Main details">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {!readOnly ? (
                <div className="sm:col-span-2 lg:col-span-3">
                  <span className="mb-1 block text-xs text-muted-foreground">Take details from a tender bid (optional)</span>
                  <SearchableSelect
                    className="w-full"
                    value={selectedBid ? bidLabel(selectedBid) : ""}
                    onChange={pickBid}
                    options={bids.map(bidLabel)}
                    placeholder="No tender bid"
                    allLabel="No tender bid"
                    searchPlaceholder="Search name of work..."
                  />
                </div>
              ) : null}
              <Field label="Name of Work" wide error={missing.nameOfWork}><Input value={form.nameOfWork} onChange={(e) => set({ nameOfWork: e.target.value })} /></Field>
              <Field label={`${party} Name`} wide error={missing.partyName}><Input value={form.partyName} onChange={(e) => set({ partyName: e.target.value })} /></Field>
              <Field label="Address" wide><Input value={form.partyAddress} onChange={(e) => set({ partyAddress: e.target.value })} /></Field>
              <Field label="Amount ₹ (before GST)" error={missing.amount}>
                {form.fees.length === 1 && !fieldTests ? (
                  <NumberInput label="Amount ₹ (before GST)" value={amount} onChange={(v) => set({ fees: [{ ...form.fees[0], amount: v }] })} />
                ) : (
                  <Input readOnly aria-label="Amount ₹ (before GST)" value={formatRs(amount)} title={fieldTests ? "Total of the tests below" : "Total of the fees in More details"} />
                )}
              </Field>
              <Field label="Quotation No." error={missing.quotationNo}><Input value={quotationNo} onChange={(e) => set({ quotationNo: e.target.value })} /></Field>
              <Field label="Date" error={missing.quotationDate}><Input type="date" value={form.quotationDate} onChange={(e) => set({ quotationDate: e.target.value })} /></Field>
              <Field label="Service">
                <Select value={form.workCategory} disabled={Boolean(lockedCategory)} onValueChange={(workCategory) => set({ workCategory })}>
                  <SelectTrigger aria-label="Service"><SelectValue /></SelectTrigger>
                  <SelectContent>{WORK_CATEGORY_OPTIONS.map((o) => <SelectItem key={o.code} value={o.code}>{o.code} — {o.label}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              {quotation ? (
                <Field label="Status">
                  {quotation?.workOrder ? (
                    <Input readOnly value={statusLabel(direction, "WON")} />
                  ) : (
                    <Select value={form.status} onValueChange={(status) => set({ status: status as QuotationStatus })}>
                      <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(ours ? (["DRAFT", "SENT", "LOST"] as const) : (["SENT", "LOST"] as const)).map((s) => (
                          <SelectItem key={s} value={s}>{statusLabel(direction, s)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
              ) : null}
            </div>
            <p className="text-sm tabular-nums">
              GST {form.gstPercent}% ₹ {formatRs(gst)} · <strong>Total ₹ {formatRs(amount + gst)}</strong>
              {form.fees.length > 1 && !fieldTests ? <span className="text-muted-foreground"> · {form.fees.length} fees, change them in More details</span> : null}
            </p>
            {form.designEstimateId ? (
              <p className="text-sm text-muted-foreground">The amount is the fee of the Detailed Design estimate. The two stay the same: a change in one also changes the other.</p>
            ) : null}
            {usesStandard && formats ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {format ? (
                  <span>
                    Standard format of {form.workCategory}:{" "}
                    <a href={resolveAttachmentUrl(format.fileUrl) ?? undefined} target="_blank" rel="noreferrer" className="text-primary underline">{format.fileName}</a>
                  </span>
                ) : isDetailedDesign(form.workCategory) || isFieldTesting(form.workCategory) ? (
                  <span>Standard format: built-in {serviceName(form.workCategory)}</span>
                ) : (
                  <span className="text-amber-500">No standard format for {form.workCategory} yet, so the Detailed Design one is used. Add it in Standard Formats.</span>
                )}
                {hasStandard ? (
                  <span className="text-emerald-500">filled in</span>
                ) : (
                  <Button type="button" size="sm" variant="outline" onClick={() => set(standard)}>Use the standard scope and terms</Button>
                )}
              </div>
            ) : null}
            <AttachmentField label={ours ? "Signed quotation" : "Vendor's quotation"} value={form.attachmentUrl} onChange={(attachmentUrl) => set({ attachmentUrl })} />
          </Section>

          {fieldTests ? (
            <Section title="Tests: tick the ones to quote, then set each one's qty and rate">
              <FieldTests value={form} onChange={(part) => set(part)} />
              <div className="flex items-end justify-end gap-4">
                <div className="w-24"><Field label="GST %"><NumberInput label="GST %" value={form.gstPercent} onChange={(gstPercent) => set({ gstPercent })} /></Field></div>
                <p className="text-right text-sm tabular-nums">
                  Amount ₹ {formatRs(amount)} + GST ₹ {formatRs(gst)}
                  <br />
                  <strong>Total ₹ {formatRs(amount + gst)}</strong>
                </p>
              </div>
            </Section>
          ) : null}

          {!readOnly ? <MoreButton
            open={showAll}
            label={ours ? "More details: GST No., payment terms, scope (already filled in)" : "More details: GST No., payment terms, scope (optional)"}
            onClick={() => setShowAll(!showAll)}
          /> : null}

          {showAll ? <>
          <Section title="Work">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ours ? (
                <Field label="Quotation from">
                  <Select value={form.companyCode} onValueChange={(companyCode) => set({ companyCode })}>
                    <SelectTrigger aria-label="Quotation from"><SelectValue /></SelectTrigger>
                    <SelectContent>{QUOTATION_COMPANIES.map((c) => <SelectItem key={c.code} value={c.code}>{c.label}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
              ) : null}
              <Field label="Department">
                <Select value={form.department || "NONE"} onValueChange={(v) => set({ department: v === "NONE" ? "" : v })}>
                  <SelectTrigger aria-label="Department"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">None</SelectItem>
                    {departments.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <div>
                <span className="mb-1 block text-xs text-muted-foreground">State / Region</span>
                <LocationCombobox value={form.state} onValueChange={(state) => set({ state })} />
              </div>
              <Field label="District"><Input value={form.district} onChange={(e) => set({ district: e.target.value })} /></Field>
              <Field label="Project Length (Km)"><NumberInput label="Project Length (Km)" value={form.projectLengthKm} onChange={(projectLengthKm) => set({ projectLengthKm })} /></Field>
            </div>
          </Section>

          <Section title={`${party} details`}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Pin Code"><Input value={form.partyPincode} onChange={(e) => set({ partyPincode: e.target.value })} /></Field>
              <Field label="GST No."><Input value={form.partyGstNumber} onChange={(e) => set({ partyGstNumber: e.target.value.toUpperCase() })} /></Field>
              <Field label="Contact Person"><Input value={form.contactName} onChange={(e) => set({ contactName: e.target.value })} /></Field>
              <Field label="Contact No."><Input value={form.contactNumber} onChange={(e) => set({ contactNumber: e.target.value })} /></Field>
              <Field label="Email"><Input value={form.email} onChange={(e) => set({ email: e.target.value })} /></Field>
            </div>
          </Section>

          {!fieldTests ? <Section title="Fees (before GST)">
            {form.fees.map((fee, i) => (
              <div key={i} className="flex flex-wrap gap-2">
                <Input
                  className="min-w-[220px] flex-1"
                  aria-label={`Fee ${i + 1}`}
                  value={fee.description}
                  placeholder={form.nameOfWork ? subjectOf(form) : "Particulars"}
                  onChange={(e) => set({ fees: form.fees.map((f, j) => (j === i ? { ...f, description: e.target.value } : f)) })}
                />
                <div className="w-40">
                  <NumberInput label={`Fee ${i + 1} amount`} value={fee.amount} onChange={(v) => set({ fees: form.fees.map((f, j) => (j === i ? { ...f, amount: v } : f)) })} />
                </div>
                {form.fees.length > 1 ? <RemoveButton label={`Remove fee ${i + 1}`} onClick={() => set({ fees: form.fees.filter((_, j) => j !== i) })} /> : null}
              </div>
            ))}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => set({ fees: [...form.fees, { description: "", amount: 0 }] })}>
                <Plus className="h-4 w-4" /> Add fee
              </Button>
              <div className="flex items-end gap-4">
                <div className="w-24"><Field label="GST %"><NumberInput label="GST %" value={form.gstPercent} onChange={(gstPercent) => set({ gstPercent })} /></Field></div>
                <p className="text-right text-sm tabular-nums">
                  Amount ₹ {formatRs(amount)} + GST ₹ {formatRs(gst)}
                  <br />
                  <strong>Total ₹ {formatRs(amount + gst)}</strong>
                </p>
              </div>
            </div>
          </Section> : null}

          <Section title="Payment Terms">
            <PaymentEditor value={form.terms.payment} amount={amount} onChange={(payment) => set({ terms: { ...form.terms, payment } })} />
          </Section>

          <Section
            title="Scope of Services"
            action={
              isDetailedDesign(form.workCategory) && form.scope.length === 0 && !readOnly ? (
                <Button type="button" size="sm" variant="outline" onClick={() => set({ scope: DD_SCOPE })}>Use Detailed Design format</Button>
              ) : null
            }
          >
            <ScopeEditor value={form.scope} onChange={(scope) => set({ scope })} />
          </Section>

          <Section title="Terms & Conditions">
            <TermsEditor value={form.terms} validityLabel={ours ? "Validity" : "Other Terms"} ours={ours} onChange={(terms) => set({ terms })} />
          </Section>

          <Section title="Remarks">
            <Field label="Remarks (not printed)"><Input value={form.remarks} onChange={(e) => set({ remarks: e.target.value })} /></Field>
          </Section>
          </> : null}
        </fieldset>
        </div>
        <div className="flex justify-end gap-2 border-t border-border/40 px-5 py-3">
          <Button variant="outline" onClick={onClose}>{readOnly ? "Close" : "Cancel"}</Button>
          {!readOnly ? (
            <Button disabled={save.isPending} onClick={submit}>
              {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null} Save Quotation
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
