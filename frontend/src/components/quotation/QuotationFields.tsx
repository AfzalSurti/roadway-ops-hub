import { useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Eye, Loader2, Paperclip, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { resolveAttachmentUrl } from "@/lib/attachments";
import type { QuotationPaymentStage, QuotationScopeSection, QuotationTerms } from "@/lib/domain";
import { formatRs, paymentGap, stageAmount } from "@/lib/quotation";

export function Field({ label, children, wide, error }: { label: string; children: ReactNode; wide?: boolean; error?: string | false }) {
  return (
    <div className={wide ? "sm:col-span-2 lg:col-span-3" : undefined}>
      <label className="block">
        <span className="mb-1 block text-xs text-muted-foreground">{label}</span>
        {children}
      </label>
      {error ? <p role="alert" className="mt-1 text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-border/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** "Rs. 15,00,000/-" as "1500000"; null when it is not a number. */
function plainNumber(text: string) {
  const plain = text.replace(/rs\.?|\/-|[,\s₹]/gi, "");
  return /^\d*\.?\d*$/.test(plain) ? plain : null;
}

export function NumberInput({ value, onChange, label }: { value: number; onChange: (value: number) => void; label: string }) {
  // What is being typed; when done, the number shows with commas.
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <Input
      inputMode="decimal"
      aria-label={label}
      value={typed ?? (value ? value.toLocaleString("en-IN", { maximumFractionDigits: 6 }) : "")}
      onChange={(e) => {
        const plain = plainNumber(e.target.value);
        if (plain === null) return;
        setTyped(e.target.value);
        onChange(Number(plain) || 0);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

/** The short form shows first; everything already filled in stays behind this button. */
export function MoreButton({ open, label, onClick }: { open: boolean; label: string; onClick: () => void }) {
  return (
    <Button type="button" variant="outline" className="w-full justify-between" aria-expanded={open} onClick={onClick}>
      {open ? "Hide details" : label}
      {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
    </Button>
  );
}

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button type="button" size="sm" variant="ghost" className="h-9 w-9 shrink-0 p-0 text-destructive" aria-label={label} onClick={onClick}>
      <Trash2 className="h-4 w-4" />
    </Button>
  );
}

const replaceAt = <T,>(items: T[], index: number, item: T) => items.map((old, i) => (i === index ? item : old));
const removeAt = <T,>(items: T[], index: number) => items.filter((_, i) => i !== index);

/** One point per line. Blank lines stay while typing and are dropped on save. */
function LinesInput({ label, value, onChange }: { label: string; value: string[]; onChange: (value: string[]) => void }) {
  return (
    <Textarea
      aria-label={label}
      rows={Math.min(8, Math.max(2, value.length + 1))}
      placeholder="One point per line"
      value={value.join("\n")}
      onChange={(e) => onChange(e.target.value === "" ? [] : e.target.value.split("\n"))}
    />
  );
}

const cleanLines = (items: string[]) => items.map((item) => item.trim()).filter(Boolean);

export const cleanScope = (scope: QuotationScopeSection[]) =>
  scope.map((s) => ({ title: s.title.trim(), items: cleanLines(s.items) })).filter((s) => s.title);

export const cleanTerms = (terms: QuotationTerms): QuotationTerms => ({
  validity: cleanLines(terms.validity),
  payment: terms.payment.filter((s) => s.description.trim() || s.value),
  timeFrame: cleanLines(terms.timeFrame),
  inclusions: cleanLines(terms.inclusions),
  exclusions: cleanLines(terms.exclusions),
  ...(["taxes", "paymentNotes", "notes", "contacts"] as const).reduce((extra, key) => (terms[key] ? { ...extra, [key]: cleanLines(terms[key]) } : extra), {})
});

export function ScopeEditor({ value, onChange }: { value: QuotationScopeSection[]; onChange: (value: QuotationScopeSection[]) => void }) {
  return (
    <div className="space-y-3">
      {value.map((section, i) => (
        <div key={i} className="flex gap-2">
          <span className="w-6 pt-2 text-right text-sm text-muted-foreground">{i + 1}.</span>
          <div className="flex-1 space-y-1.5">
            <Input
              aria-label={`Scope ${i + 1}`}
              value={section.title}
              placeholder="Scope heading"
              onChange={(e) => onChange(replaceAt(value, i, { ...section, title: e.target.value }))}
            />
            <LinesInput label={`Scope ${i + 1} points`} value={section.items} onChange={(items) => onChange(replaceAt(value, i, { ...section, items }))} />
          </div>
          <RemoveButton label={`Remove scope ${i + 1}`} onClick={() => onChange(removeAt(value, i))} />
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => onChange([...value, { title: "", items: [] }])}>
        <Plus className="h-4 w-4" /> Add scope
      </Button>
    </div>
  );
}

/** @param amount left out for a standard format, which has no amount yet */
export function PaymentEditor({ value, amount, onChange }: { value: QuotationPaymentStage[]; amount?: number; onChange: (value: QuotationPaymentStage[]) => void }) {
  // Without an amount only the percentages can be checked.
  const standard = amount === undefined;
  const gap = paymentGap(value, amount ?? 100);
  const canCheck = standard ? value.every((s) => s.unit === "PERCENT") : amount > 0;
  return (
    <div className="space-y-2">
      {value.map((stage, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <div className="w-24">
            <NumberInput label={`Stage ${i + 1} value`} value={stage.value} onChange={(v) => onChange(replaceAt(value, i, { ...stage, value: v }))} />
          </div>
          <Select value={stage.unit} onValueChange={(unit) => onChange(replaceAt(value, i, { ...stage, unit: unit as QuotationPaymentStage["unit"] }))}>
            <SelectTrigger className="w-24" aria-label={`Stage ${i + 1} unit`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="PERCENT">%</SelectItem>
              <SelectItem value="LS">LS (Rs)</SelectItem>
            </SelectContent>
          </Select>
          <Input
            className="min-w-[200px] flex-1"
            aria-label={`Stage ${i + 1}`}
            value={stage.description}
            placeholder="e.g. upon completion of Topography Survey"
            onChange={(e) => onChange(replaceAt(value, i, { ...stage, description: e.target.value }))}
          />
          {!standard ? <span className="w-28 text-right text-sm tabular-nums">₹ {formatRs(stageAmount(stage, amount))}</span> : null}
          <RemoveButton label={`Remove stage ${i + 1}`} onClick={() => onChange(removeAt(value, i))} />
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => onChange([...value, { description: "", unit: "PERCENT", value: 0 }])}>
          <Plus className="h-4 w-4" /> Add stage
        </Button>
        {value.length > 0 && canCheck ? (
          <p className={`text-sm font-medium ${gap === 0 ? "text-emerald-500" : "text-amber-500"}`}>
            {gap === 0
              ? standard ? "Stages add up to 100%" : "Stages add up to the full amount"
              : standard ? `Stages add up to ${formatRs(100 - gap)}%, not 100%` : gap > 0
                ? `₹ ${formatRs(gap)} is not covered by any stage`
                : `Stages are ₹ ${formatRs(-gap)} more than the amount`}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** @param ours our quotation to a client, which also prints taxes, a note and the contact persons */
export function TermsEditor({ value, validityLabel, ours, onChange }: { value: QuotationTerms; validityLabel: string; ours?: boolean; onChange: (value: QuotationTerms) => void }) {
  type TermsField = [Exclude<keyof QuotationTerms, "payment">, string];
  const fields: TermsField[] = [
    ...(ours ? [["taxes", "Taxes"] as TermsField] : []),
    ["validity", validityLabel],
    ...(ours ? [["paymentNotes", "Payment Terms: other lines, after the stages"] as TermsField] : []),
    ["timeFrame", "Time Frame"],
    ["inclusions", "Inclusion"],
    ["exclusions", "Exclusion"],
    ...(ours ? [["notes", "Note (printed under the fees)"], ["contacts", "In case of any query kindly contact"]] as TermsField[] : [])
  ];
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {fields.map(([key, label]) => (
        <Field key={key} label={label}>
          <LinesInput label={label} value={value[key] ?? []} onChange={(lines) => onChange({ ...value, [key]: lines })} />
        </Field>
      ))}
    </div>
  );
}

export function AttachmentField({ label, value, onChange, accept = ".pdf,.jpg,.jpeg,.png" }: {
  label: string;
  value?: string | null;
  onChange: (url: string | null, file: File) => void;
  accept?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const url = resolveAttachmentUrl(value);

  const upload = async (file: File) => {
    setUploading(true);
    try {
      onChange((await api.uploadFile(file)).url, file);
      toast.success("File uploaded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <span className="mb-1 block text-xs text-muted-foreground">{label} (up to 5 MB)</span>
      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept={accept}
          aria-label={label}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}
        />
        <Button type="button" variant="outline" className="gap-2" disabled={uploading} onClick={() => inputRef.current?.click()}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
          {value ? "Change file" : "Attach file"}
        </Button>
        {url ? (
          <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-primary underline">
            <Eye className="h-4 w-4" /> View
          </a>
        ) : null}
      </div>
    </div>
  );
}
