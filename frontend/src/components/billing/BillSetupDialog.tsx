import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { parseBillSetup, type AlreadyBilled } from "@/lib/bill-setup-import";
import type { BillingContract, BillingContractPayload, BillingHead, ProjectBillingEntry } from "@/lib/domain";
import { BILL_HEADS, formatRupees, itemAmount } from "@/lib/detailed-bill";

/** Numbers stay as text while typing, so "0." and an empty box don't jump around. */
type ItemRow = {
  key: string;
  id?: string;
  head: BillingHead;
  description: string;
  name: string;
  rate: string;
  contractQty: string;
  openingQty: string;
};

type SetupForm = {
  type: BillingContract["type"];
  typeName: string;
  /** "Other" chosen: the user names the bill type. */
  isOther: boolean;
  gstMode: BillingContract["gstMode"];
  percentage: string;
  openingAmount: string;
  tdsPercent: string;
  items: ItemRow[];
};

const emptyForm: SetupForm = {
  type: "HEAD_WISE",
  typeName: "",
  isOther: false,
  gstMode: "CGST_SGST",
  percentage: "",
  openingAmount: "",
  tdsPercent: "10",
  items: []
};

const GROUPS = BILL_HEADS.flatMap((h) => h.groups);
const inputClass = "w-full px-2 py-1.5 rounded-lg bg-secondary/50 border border-border/50 text-sm disabled:opacity-60";
const text = (value: number) => (value ? String(value) : "");
const amountOf = (row: ItemRow) => itemAmount(Number(row.rate) || 0, Number(row.contractQty) || 0);
const totalOf = (rows: ItemRow[]) => rows.reduce((sum, row) => sum + amountOf(row), 0);

function formFrom(contract: BillingContractPayload): SetupForm {
  return {
    type: contract.type,
    typeName: contract.typeName ?? "",
    isOther: Boolean(contract.typeName),
    gstMode: contract.gstMode,
    percentage: text(contract.percentage),
    openingAmount: text(contract.openingAmount),
    tdsPercent: text(contract.tdsPercent),
    items: contract.items.map((item, index) => ({
      key: item.id ?? `new-${Date.now()}-excel-${index}`,
      id: item.id,
      head: item.head,
      description: item.description,
      name: item.name,
      rate: text(item.rate),
      contractQty: text(item.contractQty),
      openingQty: text(item.openingQty)
    }))
  };
}

/** Sets how a project's RA bills are worked out: its staff and other items with rates, or a % of the contractor's cost. */
export function BillSetupDialog({
  open,
  onOpenChange,
  projectId,
  contract,
  entries
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  contract: BillingContract | null;
  entries: ProjectBillingEntry[];
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<SetupForm>(emptyForm);
  const patchForm = (patch: Partial<SetupForm>) => setForm((prev) => ({ ...prev, ...patch }));

  const fileRef = useRef<HTMLInputElement>(null);
  const [alreadyBilled, setAlreadyBilled] = useState<AlreadyBilled>("included");

  /** Only fills the boxes; nothing is saved until Save Setup. */
  const fillFromExcel = async (file: File) => {
    try {
      const setup = parseBillSetup(await file.arrayBuffer(), alreadyBilled);
      setForm(formFrom(setup));
      toast.success(
        `${setup.type === "HEAD_WISE" ? `${setup.items.length} rows filled` : "Filled"} from ${file.name}. Check them, then press Save Setup.`
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not read this file");
    }
  };

  useEffect(() => {
    if (open) setForm(contract ? formFrom(contract) : emptyForm);
    // Only when the dialog opens — a background refetch must not wipe what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const hasBills = entries.some((e) => e.isDetailed);
  const billedItemIds = new Set(entries.flatMap((e) => e.lines.map((l) => l.itemId)));
  const isPercentage = form.type === "PERCENTAGE";

  const saveMutation = useMutation({
    mutationFn: () => {
      if (form.isOther && !form.typeName.trim()) throw new Error("Type a name for the new bill type");
      return api.saveBillingContract(projectId, {
        type: form.type,
        typeName: form.isOther ? form.typeName.trim() : "",
        gstMode: form.gstMode,
        percentage: isPercentage ? Number(form.percentage) || 0 : 0,
        openingAmount: isPercentage ? Number(form.openingAmount) || 0 : 0,
        tdsPercent: Number(form.tdsPercent) || 0,
        // Saved in the bill's own order, whatever order the rows were added in.
        items: isPercentage
          ? []
          : GROUPS.flatMap((g) => form.items.filter((i) => i.head === g.head)).map((row) => ({
              id: row.id,
              head: row.head,
              description: row.description,
              name: row.name,
              rate: Number(row.rate) || 0,
              contractQty: Number(row.contractQty) || 0,
              openingQty: Number(row.openingQty) || 0
            }))
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["billing-contract", projectId] });
      toast.success("Bill setup saved");
      onOpenChange(false);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save the bill setup")
  });

  const updateItem = (key: string, patch: Partial<ItemRow>) =>
    setForm((prev) => ({ ...prev, items: prev.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) }));
  const removeItem = (key: string) => setForm((prev) => ({ ...prev, items: prev.items.filter((i) => i.key !== key) }));
  const addItem = (head: BillingHead) =>
    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          key: `new-${Date.now()}-${prev.items.length}`,
          head,
          description: "",
          name: "",
          rate: "",
          contractQty: "",
          openingQty: ""
        }
      ]
    }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Bill Setup</DialogTitle>
          <DialogDescription>
            Fill this once per project — every RA bill is then worked out from it.
            {hasBills ? " Bills are already made, so what they were worked out from is locked." : ""}
          </DialogDescription>
        </DialogHeader>

        {hasBills ? null : (
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border/40 p-3">
            <label className="text-xs text-muted-foreground space-y-1">
              <span>Was the bill in this Excel already sent?</span>
              <select
                className={inputClass}
                value={alreadyBilled}
                onChange={(e) => setAlreadyBilled(e.target.value as AlreadyBilled)}
              >
                <option value="included">Yes — I will make the next bill here</option>
                <option value="before">No — I will make this same bill here</option>
              </select>
            </label>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls"
              aria-label="RA bill Excel file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                // Cleared so that the same file can be chosen again.
                e.target.value = "";
                if (file) void fillFromExcel(file);
              }}
            />
            <Button type="button" variant="outline" className="gap-1.5" onClick={() => fileRef.current?.click()}>
              <FileSpreadsheet className="h-4 w-4" /> Fill from Excel
            </Button>
            <p className="text-xs text-muted-foreground">Replaces what is below. Nothing is saved until you press Save Setup.</p>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="text-xs text-muted-foreground space-y-1">
            <span>Bill type</span>
            <select
              className={inputClass}
              value={form.isOther ? "OTHER" : form.type}
              onChange={(e) => {
                const value = e.target.value;
                if (value === "OTHER") return patchForm({ isOther: true });
                if (value === form.type) return patchForm({ isOther: false });
                // Starts with the usual tax lines of each kind of bill; both stay editable.
                patchForm(
                  value === "PERCENTAGE"
                    ? { isOther: false, type: "PERCENTAGE", gstMode: "IGST", tdsPercent: "" }
                    : { isOther: false, type: "HEAD_WISE", gstMode: "CGST_SGST", tdsPercent: "10" }
                );
              }}
            >
              {/* Once bills are made, the way they are worked out can't change — only the name. */}
              <option value="HEAD_WISE" disabled={hasBills && form.type !== "HEAD_WISE"}>
                Staff and other heads (like RA-02)
              </option>
              <option value="PERCENTAGE" disabled={hasBills && form.type !== "PERCENTAGE"}>
                % of contractor's bill (like RA-01)
              </option>
              <option value="OTHER">{form.isOther && form.typeName.trim() ? form.typeName : "Other (new type)"}</option>
            </select>
          </label>
          {form.isOther ? (
            <>
              <label className="text-xs text-muted-foreground space-y-1">
                <span>Name of the new bill type</span>
                <input
                  className={inputClass}
                  placeholder="e.g. Lump Sum Bill"
                  maxLength={100}
                  value={form.typeName}
                  onChange={(e) => patchForm({ typeName: e.target.value })}
                />
              </label>
              <label className="text-xs text-muted-foreground space-y-1">
                <span>Worked out as</span>
                <select
                  className={inputClass}
                  value={form.type}
                  disabled={hasBills}
                  title={hasBills ? "Bills are already made this way" : undefined}
                  onChange={(e) => patchForm({ type: e.target.value as SetupForm["type"] })}
                >
                  <option value="HEAD_WISE">Staff and other heads, rate x quantity</option>
                  <option value="PERCENTAGE">% of contractor's bill</option>
                </select>
              </label>
            </>
          ) : null}
          <label className="text-xs text-muted-foreground space-y-1">
            <span>GST</span>
            <select
              className={inputClass}
              value={form.gstMode}
              disabled={hasBills}
              onChange={(e) => patchForm({ gstMode: e.target.value as SetupForm["gstMode"] })}
            >
              <option value="CGST_SGST">SGST 9% + CGST 9%</option>
              <option value="IGST">IGST 18%</option>
            </select>
          </label>
          <label className="text-xs text-muted-foreground space-y-1">
            <span>TDS % shown on the bill (blank = not shown)</span>
            <input
              type="number"
              min="0"
              step="any"
              className={inputClass}
              value={form.tdsPercent}
              onChange={(e) => patchForm({ tdsPercent: e.target.value })}
            />
          </label>
        </div>

        {isPercentage ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs text-muted-foreground space-y-1">
              <span>Our charges, % of the contractor's cost</span>
              <input
                type="number"
                min="0"
                step="any"
                placeholder="e.g. 0.414"
                className={inputClass}
                value={form.percentage}
                disabled={hasBills}
                onChange={(e) => patchForm({ percentage: e.target.value })}
              />
            </label>
            <label className="text-xs text-muted-foreground space-y-1">
              <span>Already billed before using this page (without GST)</span>
              <input
                type="number"
                min="0"
                step="any"
                placeholder="0"
                className={inputClass}
                value={form.openingAmount}
                disabled={hasBills}
                onChange={(e) => patchForm({ openingAmount: e.target.value })}
              />
            </label>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              "Already billed" is the quantity billed before you started using this page. Leave it blank for a new project.
            </p>
            {GROUPS.map(({ head, label, unit }) => {
              const rows = form.items.filter((i) => i.head === head);
              return (
                <section key={head} className="rounded-xl border border-border/40 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">{label}</h3>
                    <div className="flex items-center gap-3">
                      {rows.length ? (
                        <span className="text-xs tabular-nums text-muted-foreground">{formatRupees(totalOf(rows))}</span>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1 h-7"
                        aria-label={`Add to ${label}`}
                        onClick={() => addItem(head)}
                      >
                        <Plus className="h-3.5 w-3.5" /> Add
                      </Button>
                    </div>
                  </div>
                  {rows.length ? (
                    <div className="overflow-x-auto mt-2">
                      <table className="w-full text-sm min-w-[900px]">
                        <thead>
                          <tr className="text-xs text-muted-foreground">
                            <th className="p-1 text-left font-medium">Position / Description</th>
                            <th className="p-1 text-left font-medium">Name / Vehicle no.</th>
                            <th className="p-1 text-right font-medium w-32">Rate</th>
                            <th className="p-1 text-right font-medium w-28">Contract ({unit})</th>
                            <th className="p-1 text-right font-medium w-28">Already billed</th>
                            <th className="p-1 text-right font-medium w-32">Amount</th>
                            <th className="w-8" />
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row) => {
                            const billed = Boolean(row.id && billedItemIds.has(row.id));
                            const of = row.description || label;
                            const numberCell = (field: "rate" | "contractQty" | "openingQty", name: string, locked: boolean) => (
                              <input
                                type="number"
                                min="0"
                                step="any"
                                aria-label={`${name}, ${of}`}
                                title={locked ? "Already billed — add a new row for a new rate" : undefined}
                                className={`${inputClass} text-right`}
                                value={row[field]}
                                disabled={locked}
                                onChange={(e) => updateItem(row.key, { [field]: e.target.value })}
                              />
                            );
                            return (
                              <tr key={row.key}>
                                <td className="p-1">
                                  <input
                                    aria-label={`Description, ${label}`}
                                    className={inputClass}
                                    value={row.description}
                                    onChange={(e) => updateItem(row.key, { description: e.target.value })}
                                  />
                                </td>
                                <td className="p-1">
                                  <input
                                    aria-label={`Name, ${of}`}
                                    className={inputClass}
                                    value={row.name}
                                    onChange={(e) => updateItem(row.key, { name: e.target.value })}
                                  />
                                </td>
                                <td className="p-1">{numberCell("rate", "Rate", billed)}</td>
                                <td className="p-1">{numberCell("contractQty", "Contract quantity", false)}</td>
                                <td className="p-1">{numberCell("openingQty", "Already billed", billed)}</td>
                                <td className="p-1 text-right tabular-nums">{formatRupees(amountOf(row))}</td>
                                <td className="p-1 text-right">
                                  <button
                                    type="button"
                                    disabled={billed}
                                    title={billed ? "Already billed, so it can't be removed" : "Remove"}
                                    aria-label={`Remove ${of}`}
                                    className="text-destructive disabled:opacity-30"
                                    onClick={() => removeItem(row.key)}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </section>
              );
            })}
            <p className="text-right text-sm font-semibold">
              Contract total (without GST): {formatRupees(totalOf(form.items))}
            </p>
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button className="gap-1.5" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
            {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Save Setup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
