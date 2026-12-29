import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileText, Loader2, Plus, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Field, NumberInput, RemoveButton, Section } from "@/components/quotation/QuotationFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import {
  computeEstimate,
  defaultEstimateData,
  emptyEstimate,
  geotechOf,
  type DesignEstimateData,
  type DesignEstimateItem,
  type DesignEstimatePayload
} from "@/lib/design-estimate";
import { formatRs } from "@/lib/quotation";

type Tab = "details" | "estimate";
type ListKey = "perKm" | "lumpSum" | "structures" | "misc";

function toForm(e: DesignEstimateItem): DesignEstimatePayload {
  const { nameOfWork, partyName, partyAddress, department, state, lengthKm, data, estimatedAmount, quotedFee } = e;
  return { nameOfWork, partyName, partyAddress, department, state, lengthKm, data, estimatedAmount, quotedFee };
}

function Table({ head, children, foot }: { head: string[]; children: ReactNode; foot?: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border/40">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="bg-secondary/30 text-left text-xs text-muted-foreground">
            {head.map((h, i) => (
              <th key={`${h}-${i}`} className={`p-2 font-medium ${i > 0 ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
        {foot ? <tfoot className="font-semibold">{foot}</tfoot> : null}
      </table>
    </div>
  );
}

const Money = ({ value }: { value: number }) => <td className="p-2 text-right tabular-nums">{formatRs(value)}</td>;

/**
 * A Detailed Design estimate in two parts: the project details (length and quantities, from Schedule B & C),
 * and the estimate with every rate editable. The fee to quote starts at the estimate and can be changed.
 */
export function DesignEstimateDialog({
  estimate,
  readOnly = false,
  onClose,
  onMakeQuotation
}: {
  /** null = a new one */
  estimate: DesignEstimateItem | null;
  readOnly?: boolean;
  onClose: () => void;
  /** Opens the quotation form filled from the saved estimate. */
  onMakeQuotation?: (estimate: DesignEstimateItem) => void;
}) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("details");
  const [form, setForm] = useState<DesignEstimatePayload>(() => (estimate ? toForm(estimate) : emptyEstimate()));
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<DesignEstimatePayload>) => setForm((prev) => ({ ...prev, ...patch }));
  const setData = (patch: Partial<DesignEstimateData>) => setForm((prev) => ({ ...prev, data: { ...prev.data, ...patch } }));
  const update = <K extends ListKey>(key: K, index: number, patch: Partial<DesignEstimateData[K][number]>) =>
    setData({ [key]: form.data[key].map((row, i) => (i === index ? { ...row, ...patch } : row)) } as Partial<DesignEstimateData>);
  const add = <K extends ListKey>(key: K, row: DesignEstimateData[K][number]) => setData({ [key]: [...form.data[key], row] } as Partial<DesignEstimateData>);
  const remove = (key: ListKey, index: number) => setData({ [key]: form.data[key].filter((_, i) => i !== index) } as Partial<DesignEstimateData>);

  const figures = computeEstimate(form.lengthKm, form.data);
  // Until a fee is typed, the estimate (rounded to the rupee) is quoted.
  const fee = form.quotedFee || Math.round(figures.amount);
  const length = form.lengthKm || 0;

  const save = useMutation({
    mutationFn: () => api.saveDesignEstimate(estimate?.id ?? null, { ...form, nameOfWork: form.nameOfWork.trim(), estimatedAmount: figures.amount, quotedFee: fee }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["design-estimates"] });
      // Its quotation took the new fee.
      void queryClient.invalidateQueries({ queryKey: ["quotations"] });
    },
    onError: (error) => toast.error(error.message)
  });

  const submit = async (thenQuote: boolean) => {
    setTried(true);
    if (!form.nameOfWork.trim()) {
      setTab("details");
      return toast.error("Enter the name of work");
    }
    try {
      const saved = await save.mutateAsync();
      toast.success("Estimate saved");
      onClose();
      if (thenQuote) onMakeQuotation?.(saved);
    } catch {
      // The error is shown by onError.
    }
  };

  const ro = readOnly;
  const textCell = (value: string, onChange: (v: string) => void, label: string) => (
    <td className="p-1.5">{ro ? value : <Input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />}</td>
  );
  const numCell = (value: number, onChange: (v: number) => void, label: string) => (
    <td className="w-36 p-1.5 text-right">{ro ? formatRs(value) : <NumberInput label={label} value={value} onChange={onChange} />}</td>
  );
  const removeCell = (key: ListKey, i: number, label: string) => (ro ? null : <td className="w-10 p-1"><RemoveButton label={`Remove ${label}`} onClick={() => remove(key, i)} /></td>);
  const addButton = (label: string, onClick: () => void) =>
    ro ? null : (
      <Button type="button" size="sm" variant="outline" className="gap-1" onClick={onClick}>
        <Plus className="h-3.5 w-3.5" /> {label}
      </Button>
    );
  const edit = ro ? [] : [""];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{estimate ? "Detailed Design Estimate" : "New Detailed Design Estimate"}</DialogTitle>
          <DialogDescription>
            Enter the project details from Schedule B &amp; C, then check the rates. The quotation is made from the fee worked out here.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-2">
          <Button variant={tab === "details" ? "default" : "outline"} aria-pressed={tab === "details"} onClick={() => setTab("details")}>
            1. Project Details
          </Button>
          <Button variant={tab === "estimate" ? "default" : "outline"} aria-pressed={tab === "estimate"} onClick={() => setTab("estimate")}>
            2. Estimate &amp; Rates
          </Button>
          <div className="ml-auto rounded-lg border border-primary/40 bg-primary/5 px-3 py-1.5 text-sm">
            Fee to quote: <strong className="tabular-nums">₹{formatRs(fee)}</strong>
          </div>
        </div>

        {tab === "details" ? (
          <div className="space-y-4">
            <Section title="Project">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Name of Work" wide error={tried && !form.nameOfWork.trim() && "Enter the name of work"}>
                  <Textarea aria-label="Name of Work" rows={3} readOnly={ro} value={form.nameOfWork} onChange={(e) => set({ nameOfWork: e.target.value })} />
                </Field>
                <Field label="Client (To)">
                  <Input aria-label="Client" readOnly={ro} value={form.partyName} onChange={(e) => set({ partyName: e.target.value })} placeholder="e.g. M/s Heera Ram Godara" />
                </Field>
                <Field label="Client Address">
                  <Input aria-label="Client Address" readOnly={ro} value={form.partyAddress} onChange={(e) => set({ partyAddress: e.target.value })} />
                </Field>
                <Field label="Project Length (km)">
                  {ro ? <Input readOnly value={form.lengthKm} /> : <NumberInput label="Project Length (km)" value={form.lengthKm} onChange={(lengthKm) => set({ lengthKm })} />}
                </Field>
                <Field label="Department">
                  <Input aria-label="Department" readOnly={ro} value={form.department} onChange={(e) => set({ department: e.target.value })} placeholder="e.g. NHAI, PWD" />
                </Field>
                <Field label="State">
                  <Input aria-label="State" readOnly={ro} value={form.state} onChange={(e) => set({ state: e.target.value })} />
                </Field>
              </div>
            </Section>

            <Section title="Structures (Schedule B)" action={addButton("Add structure", () => add("structures", { label: "", count: 0, rate: 0, boreholes: 0, depth: 0 }))}>
              <Table head={["Structure", "No. of Structures", "Boreholes", "Borehole Depth (m)", ...edit]}>
                {form.data.structures.map((s, i) => (
                  <tr key={i} className="border-t border-border/20">
                    {textCell(s.label, (label) => update("structures", i, { label }), `Structure ${i + 1} name`)}
                    {numCell(s.count, (count) => update("structures", i, { count }), `${s.label || "Structure"} nos`)}
                    {numCell(s.boreholes, (boreholes) => update("structures", i, { boreholes }), `${s.label || "Structure"} boreholes`)}
                    {numCell(s.depth, (depth) => update("structures", i, { depth }), `${s.label || "Structure"} depth`)}
                    {removeCell("structures", i, s.label || "structure")}
                  </tr>
                ))}
              </Table>
            </Section>

            <Section title="Miscellaneous Works (Schedule B & C)" action={addButton("Add item", () => add("misc", { label: "", qty: 0, unit: "Nos", rate: 0 }))}>
              <Table head={["Item", "Quantity", "Unit", ...edit]}>
                {form.data.misc.map((m, i) => (
                  <tr key={i} className="border-t border-border/20">
                    {textCell(m.label, (label) => update("misc", i, { label }), `Item ${i + 1} name`)}
                    {numCell(m.qty, (qty) => update("misc", i, { qty }), `${m.label || "Item"} quantity`)}
                    <td className="w-28 p-1.5">{ro ? m.unit : <Input aria-label={`${m.label || "Item"} unit`} value={m.unit} onChange={(e) => update("misc", i, { unit: e.target.value })} />}</td>
                    {removeCell("misc", i, m.label || "item")}
                  </tr>
                ))}
              </Table>
            </Section>

            {!ro ? (
              <div className="flex justify-end">
                <Button onClick={() => setTab("estimate")}>Next: Estimate &amp; Rates</Button>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            {!ro ? (
              <div className="flex justify-end">
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1"
                  onClick={() => {
                    if (!window.confirm("Put back the standard rates? The quantities stay.")) return;
                    const standard = defaultEstimateData();
                    setData({
                      boreRate: standard.boreRate,
                      additionalPercent: standard.additionalPercent,
                      perKm: standard.perKm,
                      lumpSum: standard.lumpSum,
                      structures: form.data.structures.map((s) => ({ ...s, rate: standard.structures.find((d) => d.label === s.label)?.rate ?? s.rate })),
                      misc: form.data.misc.map((m) => ({ ...m, rate: standard.misc.find((d) => d.label === m.label)?.rate ?? m.rate }))
                    });
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Standard rates
                </Button>
              </div>
            ) : null}

            <Section title={`Per km Items (× ${formatRs(length)} km)`} action={addButton("Add item", () => add("perKm", { label: "", rate: 0 }))}>
              <Table
                head={["Item", "Rate / Km (₹)", "Amount (₹)", ...edit]}
                foot={<tr className="border-t border-border/40"><td className="p-2" colSpan={2}>Total</td><Money value={figures.perKm} />{ro ? null : <td />}</tr>}
              >
                {form.data.perKm.map((p, i) => (
                  <tr key={i} className="border-t border-border/20">
                    {textCell(p.label, (label) => update("perKm", i, { label }), `Per km item ${i + 1} name`)}
                    {numCell(p.rate, (rate) => update("perKm", i, { rate }), `${p.label || "Item"} rate per km`)}
                    <Money value={p.rate * length} />
                    {removeCell("perKm", i, p.label || "item")}
                  </tr>
                ))}
              </Table>
            </Section>

            <Section title="Lump Sum Items" action={addButton("Add item", () => add("lumpSum", { label: "", amount: 0 }))}>
              <Table head={["Item", "Amount (₹)", ...edit]}>
                {form.data.lumpSum.map((l, i) => (
                  <tr key={i} className="border-t border-border/20">
                    {textCell(l.label, (label) => update("lumpSum", i, { label }), `Lump sum item ${i + 1} name`)}
                    {numCell(l.amount, (amount) => update("lumpSum", i, { amount }), `${l.label || "Item"} amount`)}
                    {removeCell("lumpSum", i, l.label || "item")}
                  </tr>
                ))}
              </Table>
            </Section>

            <Section title="Geotechnical Investigation & Design Charges of Structures">
              <div className="max-w-xs">
                <Field label="Borehole rate per running metre (soil / rock) ₹">
                  {ro ? <Input readOnly value={formatRs(form.data.boreRate)} /> : <NumberInput label="Borehole rate per Rm" value={form.data.boreRate} onChange={(boreRate) => setData({ boreRate })} />}
                </Field>
              </div>
              <Table
                head={["Structure", "Nos", "Boreholes", "Depth (m)", "Geotechnical (₹)", "Rate / Nos (₹)", "Design Charges (₹)"]}
                foot={
                  <tr className="border-t border-border/40">
                    <td className="p-2" colSpan={4}>Total</td>
                    <Money value={figures.geotech} />
                    <td />
                    <Money value={figures.structures} />
                  </tr>
                }
              >
                {form.data.structures.map((s, i) => (
                  <tr key={i} className="border-t border-border/20">
                    <td className="p-2">{s.label || "—"}</td>
                    <td className="p-2 text-right tabular-nums">{formatRs(s.count)}</td>
                    <td className="p-2 text-right tabular-nums">{formatRs(s.boreholes)}</td>
                    <td className="p-2 text-right tabular-nums">{formatRs(s.depth)}</td>
                    <Money value={geotechOf(s, form.data.boreRate)} />
                    {numCell(s.rate, (rate) => update("structures", i, { rate }), `${s.label || "Structure"} design rate`)}
                    <Money value={s.count * s.rate} />
                  </tr>
                ))}
              </Table>
              <p className="text-xs text-muted-foreground">Nos, boreholes and depth are entered in 1. Project Details.</p>
            </Section>

            <Section title="Design Charges of Miscellaneous Works">
              <Table
                head={["Item", "Quantity", "Unit", "Rate (₹)", "Amount (₹)"]}
                foot={<tr className="border-t border-border/40"><td className="p-2" colSpan={4}>Total</td><Money value={figures.misc} /></tr>}
              >
                {form.data.misc.map((m, i) => (
                  <tr key={i} className="border-t border-border/20">
                    <td className="p-2">{m.label || "—"}</td>
                    <td className="p-2 text-right tabular-nums">{formatRs(m.qty)}</td>
                    <td className="p-2 text-right">{m.unit}</td>
                    {numCell(m.rate, (rate) => update("misc", i, { rate }), `${m.label || "Item"} rate`)}
                    <Money value={m.qty * m.rate} />
                  </tr>
                ))}
              </Table>
            </Section>

            <Section title="Summary">
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                {[
                  ["Per km items", figures.perKm],
                  ["Lump sum items", figures.lumpSum],
                  ["Geotechnical investigation", figures.geotech],
                  ["Design charges of structures", figures.structures],
                  ["Design charges of miscellaneous works", figures.misc]
                ].map(([label, value]) => (
                  <div key={label as string} className="flex justify-between border-b border-border/30 py-1">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="tabular-nums">₹{formatRs(value as number)}</dd>
                  </div>
                ))}
                <div className="flex justify-between border-b border-border/30 py-1 font-semibold sm:col-span-2">
                  <dt>Design Charges</dt>
                  <dd className="tabular-nums">₹{formatRs(figures.designCharges)}</dd>
                </div>
                <div className="flex justify-between py-1">
                  <dt className="text-muted-foreground">Rate per km</dt>
                  <dd className="tabular-nums">₹{formatRs(figures.ratePerKm)}</dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-1">
                  <dt className="text-muted-foreground">Additional expenses (%)</dt>
                  <dd className="w-28">
                    {ro ? `${form.data.additionalPercent}%` : <NumberInput label="Additional expenses %" value={form.data.additionalPercent} onChange={(additionalPercent) => setData({ additionalPercent })} />}
                  </dd>
                </div>
                <div className="flex justify-between py-1">
                  <dt className="text-muted-foreground">Rate per km with additional expenses</dt>
                  <dd className="tabular-nums">₹{formatRs(figures.ratePerKmWithAdditional)}</dd>
                </div>
                <div className="flex justify-between py-1 font-semibold">
                  <dt>Estimated Amount{length > 0 ? ` (× ${formatRs(length)} km)` : ""}</dt>
                  <dd className="tabular-nums">₹{formatRs(figures.amount)}</dd>
                </div>
              </dl>
              <div className="mt-3 grid items-end gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 sm:grid-cols-[1fr_auto]">
                <Field label="Fee to quote (₹, before GST) — starts at the estimate, change it to round off or after discussion">
                  {ro ? <Input readOnly value={formatRs(fee)} /> : <NumberInput label="Fee to quote" value={fee} onChange={(quotedFee) => set({ quotedFee })} />}
                </Field>
                {!ro && form.quotedFee ? (
                  <Button variant="outline" size="sm" onClick={() => set({ quotedFee: 0 })}>
                    Use the estimate
                  </Button>
                ) : null}
              </div>
              {estimate?.quotation ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  Quotation {estimate.quotation.quotationNo} is made from this estimate: saving changes its fee to ₹{formatRs(fee)} too.
                </p>
              ) : null}
            </Section>
          </div>
        )}

        {!ro ? (
          <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-border/40 bg-background pt-3">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="outline" disabled={save.isPending} onClick={() => void submit(false)}>
              {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Save Estimate
            </Button>
            {onMakeQuotation && !estimate?.quotationId ? (
              <Button className="gap-1.5" disabled={save.isPending} onClick={() => void submit(true)}>
                <FileText className="h-4 w-4" /> Save &amp; Make Quotation
              </Button>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
