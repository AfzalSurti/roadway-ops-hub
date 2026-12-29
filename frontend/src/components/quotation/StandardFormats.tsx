import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Loader2, Pencil, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { AttachmentField, cleanScope, cleanTerms, PaymentEditor, ScopeEditor, Section, TermsEditor } from "@/components/quotation/QuotationFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { resolveAttachmentUrl } from "@/lib/attachments";
import { WORK_CATEGORY_OPTIONS, type QuotationFormatItem, type QuotationFormatPayload } from "@/lib/domain";
import { EMPTY_TERMS, formatDay } from "@/lib/quotation";
import { readQuotationFormat } from "@/lib/quotation-format-import";

type Service = (typeof WORK_CATEGORY_OPTIONS)[number];

/** One standard quotation per service. A new quotation for the service starts from it. */
export function StandardFormats({ readOnly }: { readOnly: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<Service | null>(null);
  const { data: formats = [], isLoading, error } = useQuery({ queryKey: ["quotation-formats"], queryFn: () => api.getQuotationFormats() });
  const remove = useMutation({
    mutationFn: (code: string) => api.deleteQuotationFormat(code),
    onSuccess: () => {
      toast.success("Standard format removed");
      void queryClient.invalidateQueries({ queryKey: ["quotation-formats"] });
    },
    onError: (e) => toast.error(e.message)
  });

  if (isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin" />;
  if (error) return <p className="glass-panel p-10 text-center text-muted-foreground">{error.message}</p>;

  return (
    <div className="glass-panel overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="border-b border-border/50 text-left text-muted-foreground">
            <th className="p-3 font-medium">Service</th>
            <th className="p-3 font-medium">Standard file</th>
            <th className="p-3 font-medium">Filled in from it</th>
            <th className="p-3 font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {WORK_CATEGORY_OPTIONS.map((service) => {
            const format = formats.find((f) => f.workCategory === service.code);
            return (
              <tr key={service.code} className="border-b border-border/30 align-top">
                <td className="p-3 font-medium">{service.code} — {service.label}</td>
                <td className="p-3">
                  {format ? (
                    <>
                      <a href={resolveAttachmentUrl(format.fileUrl) ?? undefined} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline">
                        <Eye className="h-4 w-4" /> {format.fileName}
                      </a>
                      <p className="text-xs text-muted-foreground">{formatDay(format.updatedAt)}</p>
                    </>
                  ) : <span className="text-muted-foreground">{service.code === "DD" ? "Built-in Detailed Design format" : "Not added yet"}</span>}
                </td>
                <td className="p-3">{format ? `${format.scope.length} scope headings, ${format.terms.payment.length} payment stages` : "—"}</td>
                <td className="p-3">
                  {!readOnly ? (
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="outline" className="gap-1" aria-label={`${format ? "Change" : "Add"} standard ${service.code}`} onClick={() => setOpen(service)}>
                        {format ? <Pencil className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />} {format ? "Change" : "Add Standard"}
                      </Button>
                      {format ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive"
                          aria-label={`Remove standard ${service.code}`}
                          disabled={remove.isPending}
                          onClick={() => window.confirm(`Remove the standard format of ${service.label}? Quotations already made stay as they are.`) && remove.mutate(service.code)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {open ? <FormatDialog service={open} format={formats.find((f) => f.workCategory === open.code)} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

function FormatDialog({ service, format, onClose }: { service: Service; format?: QuotationFormatItem; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<QuotationFormatPayload>(
    () => format ? { fileUrl: format.fileUrl, fileName: format.fileName, scope: format.scope, terms: format.terms } : { fileUrl: "", fileName: "", scope: [], terms: EMPTY_TERMS }
  );
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);

  const read = async (file: File) => {
    try {
      const { scope, terms } = await readQuotationFormat(file);
      const points = [terms.validity, terms.payment, terms.timeFrame, terms.inclusions, terms.exclusions].reduce((sum, list) => sum + list.length, 0);
      if (!scope.length && !points) {
        throw new Error('No headings such as "Scope of Services" or "Payment Terms" were found in this file. Type the format below, or upload a file with these headings.');
      }
      setForm((prev) => ({ ...prev, scope, terms }));
      setMessage({ text: `Read from the file: ${scope.length} scope headings, ${terms.payment.length} payment stages and ${points - terms.payment.length} other terms. Check them below, then save.`, bad: false });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Could not read the file", bad: true });
    }
  };

  const save = useMutation({
    mutationFn: () => api.saveQuotationFormat(service.code, { ...form, scope: cleanScope(form.scope), terms: cleanTerms(form.terms) }),
    onSuccess: () => {
      toast.success(`Standard format of ${service.code} saved`);
      void queryClient.invalidateQueries({ queryKey: ["quotation-formats"] });
      onClose();
    },
    onError: (error) => toast.error(error.message)
  });

  const submit = () => {
    if (!form.fileUrl) return toast.error("Upload the standard file first");
    if (!cleanScope(form.scope).length) return toast.error("Add the scope of services");
    if (form.terms.payment.some((s) => s.value && !s.description.trim())) return toast.error("Write what each payment stage is for");
    save.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[92vh] w-[96vw] max-w-5xl flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border/40 px-5 py-4">
          <DialogTitle>Standard format: {service.code} — {service.label}</DialogTitle>
          <DialogDescription>Upload the standard quotation. Its scope and terms are filled in whenever {service.code} is chosen for a new quotation.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <Section title="File">
            <AttachmentField
              label="Standard quotation: PDF, Word or Excel"
              accept=".pdf,.docx,.xlsx,.xls"
              value={form.fileUrl || null}
              onChange={(url, file) => {
                setForm((prev) => ({ ...prev, fileUrl: url ?? "", fileName: file.name }));
                void read(file);
              }}
            />
            {form.fileName ? <p className="text-sm">{form.fileName}</p> : null}
            {message ? <p role="status" className={`text-sm ${message.bad ? "text-destructive" : "text-emerald-500"}`}>{message.text}</p> : null}
          </Section>
          <Section title="Scope of Services"><ScopeEditor value={form.scope} onChange={(scope) => setForm((prev) => ({ ...prev, scope }))} /></Section>
          <Section title="Payment Terms">
            <PaymentEditor value={form.terms.payment} onChange={(payment) => setForm((prev) => ({ ...prev, terms: { ...prev.terms, payment } }))} />
          </Section>
          <Section title="Terms & Conditions"><TermsEditor value={form.terms} validityLabel="Validity" ours onChange={(terms) => setForm((prev) => ({ ...prev, terms }))} /></Section>
        </div>
        <div className="flex justify-end gap-2 border-t border-border/40 px-5 py-3">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={save.isPending} onClick={submit}>
            {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null} Save Standard
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
