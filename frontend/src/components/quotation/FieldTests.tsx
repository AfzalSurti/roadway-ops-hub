import { Plus } from "lucide-react";
import { NumberInput, RemoveButton } from "@/components/quotation/QuotationFields";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { QuotationFee, QuotationPayload } from "@/lib/domain";
import { FH_TESTS, formatRs, round2, toggleFieldTest } from "@/lib/quotation";

type Part = Pick<QuotationPayload, "fees" | "terms">;

/** The amount of a row: qty x rate, or the amount typed for a fee without a rate. */
const rowAmount = (fee: QuotationFee) => (fee.rate === undefined ? fee.amount : round2((fee.qty ?? 0) * fee.rate));

/**
 * Field Highway Testing: tick the tests to quote; each one adds its row (wording, qty, unit and rate,
 * all to be changed for the job) and its inclusion and exclusion lines.
 */
export function FieldTests({ value, onChange }: { value: Part; onChange: (value: Part) => void }) {
  const ticked = new Set(value.fees.map((f) => f.test).filter(Boolean));
  const setRow = (i: number, patch: Partial<QuotationFee>) =>
    onChange({
      ...value,
      fees: value.fees.map((f, j) => {
        if (j !== i) return f;
        const row = { ...f, ...patch };
        return { ...row, amount: rowAmount(row) };
      })
    });

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
        {FH_TESTS.map((test, i) => (
          <label key={test.key} className="flex items-center gap-2 text-sm">
            <Checkbox checked={ticked.has(test.key)} onCheckedChange={(on) => onChange(toggleFieldTest(value, test.key, on === true))} />
            {i > 0 ? `${i}. ` : ""}{test.name}
          </label>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="w-8 p-1 font-medium">Sr.</th>
              <th className="p-1 font-medium">Particulars</th>
              <th className="w-24 p-1 font-medium">Qty</th>
              <th className="w-28 p-1 font-medium">Unit</th>
              <th className="w-32 p-1 font-medium">Rate ₹</th>
              <th className="w-32 p-1 text-right font-medium">Amount ₹</th>
              <th className="w-10 p-1" />
            </tr>
          </thead>
          <tbody>
            {value.fees.map((fee, i) => (
              <tr key={i} className="align-top">
                <td className="p-1 pt-3 text-muted-foreground">{i + 1}</td>
                <td className="p-1">
                  <Textarea aria-label={`Particulars ${i + 1}`} rows={2} value={fee.description} onChange={(e) => setRow(i, { description: e.target.value })} />
                </td>
                <td className="p-1"><NumberInput label={`Qty ${i + 1}`} value={fee.qty ?? 1} onChange={(qty) => setRow(i, { qty, rate: fee.rate ?? fee.amount })} /></td>
                <td className="p-1"><Input aria-label={`Unit ${i + 1}`} value={fee.unit ?? "Job"} onChange={(e) => setRow(i, { unit: e.target.value })} /></td>
                <td className="p-1"><NumberInput label={`Rate ${i + 1}`} value={fee.rate ?? fee.amount} onChange={(rate) => setRow(i, { rate, qty: fee.qty ?? 1 })} /></td>
                <td className="p-1 pt-3 text-right tabular-nums">{formatRs(fee.amount)}</td>
                <td className="p-1">
                  <RemoveButton
                    label={`Remove row ${i + 1}`}
                    onClick={() => onChange(fee.test ? toggleFieldTest(value, fee.test, false) : { ...value, fees: value.fees.filter((_, j) => j !== i) })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="gap-1"
        onClick={() => onChange({ ...value, fees: [...value.fees, { description: "", qty: 1, unit: "Job", rate: 0, amount: 0 }] })}
      >
        <Plus className="h-4 w-4" /> Add another item (e.g. Road Safety Audit)
      </Button>
    </div>
  );
}
