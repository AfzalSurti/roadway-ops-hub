import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { readBillingWorkbook, type BillingWorkbookSheet } from "@/lib/billing-import";
import { billFormToPayload } from "@/components/billing/BillFormFields";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";

type ProjectOption = { id: string; projectNumber: string | null; name: string };

type SheetResult = { sheetName: string; projectAdded: boolean; added: number; skipped: number; messages: string[] };

/**
 * Imports a workbook with one bill register per project (like the AE Details file) in one go. Each sheet goes
 * to the project whose number is in its title block; a project not in the system yet is added first, with
 * the sheet's name and project cost. Bills already in the system are skipped by RA bill number.
 */
export function BillWorkbookImportDialog({
  open,
  onOpenChange,
  projects
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: ProjectOption[];
}) {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<BillingWorkbookSheet[]>([]);
  const [results, setResults] = useState<SheetResult[] | null>(null);

  const byNumber = new Map(projects.map((p) => [(p.projectNumber ?? "").trim().toUpperCase(), p]));
  const billCount = sheets.reduce((sum, sheet) => sum + sheet.rows.length, 0);
  const newCount = sheets.filter((sheet) => !byNumber.has(sheet.projectNumber)).length;

  const reset = () => {
    setFileName("");
    setSheets([]);
    setResults(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const importMutation = useMutation({
    mutationFn: async () => {
      const done: SheetResult[] = [];
      // One project at a time, so a problem with one sheet doesn't stop the others.
      for (const sheet of sheets) {
        let projectId = byNumber.get(sheet.projectNumber)?.id;
        let projectAdded = false;
        try {
          if (!projectId) {
            const project = await api.registerBillingProject({
              projectNumber: sheet.projectNumber,
              name: sheet.sheetName.trim(),
              projectCost: sheet.projectCost
            });
            projectId = project.id;
            projectAdded = project.action !== "existing";
          }
          const result = sheet.rows.length
            ? await api.importProjectBillingEntries(projectId, sheet.rows.map((row) => billFormToPayload(row.form)))
            : { createdCount: 0, failedCount: 0, errors: [] };
          done.push({
            sheetName: sheet.sheetName,
            projectAdded,
            added: result.createdCount,
            skipped: result.failedCount + sheet.errors.length,
            messages: [
              ...sheet.errors.map((e) => `Row ${e.excelRow}: ${e.message}`),
              ...result.errors.map((e) => `Row ${sheet.rows[e.row - 1]?.excelRow ?? e.row}: ${e.message}`)
            ]
          });
        } catch (error) {
          done.push({
            sheetName: sheet.sheetName,
            projectAdded,
            added: 0,
            skipped: sheet.rows.length,
            messages: [error instanceof Error ? error.message : "Import failed"]
          });
        }
      }
      return done;
    },
    onSuccess: async (done) => {
      setResults(done);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["billing-projects"] }),
        queryClient.invalidateQueries({ queryKey: ["billing-entries"] }),
        queryClient.invalidateQueries({ queryKey: ["sales-plan"] })
      ]);
      const projectsAdded = done.filter((r) => r.projectAdded).length;
      toast.success(
        `${done.reduce((sum, r) => sum + r.added, 0)} bill(s) added${projectsAdded ? `, ${projectsAdded} project(s) added` : ""}`
      );
    }
  });

  const onFileChange = async (file: File | null) => {
    reset();
    if (!file) return;
    setFileName(file.name);
    try {
      const found = readBillingWorkbook(await file.arrayBuffer());
      setSheets(found);
      if (found.length === 0) toast.error("No sheet in this file names a project number (e.g. GSAE2501R)");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not read Excel file");
    }
  };

  const resultFor = (sheetName: string) => results?.find((r) => r.sheetName === sheetName);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && importMutation.isPending) return;
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import all projects' bills</DialogTitle>
          <DialogDescription>
            For a workbook with one bill register per project (like the AE Details file). Each sheet goes to the project
            whose number is in its title block; a project not in the system yet is added first with the sheet's name and
            project cost. The Difference column and other extra columns are not imported, and bills already in the system
            are skipped.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => fileInputRef.current?.click()}>
              <FileUp className="h-3.5 w-3.5" /> Choose Excel file
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => void onFileChange(e.target.files?.[0] ?? null)}
            />
            {fileName ? (
              <span className="text-xs text-muted-foreground">
                {fileName} · {sheets.length} project sheet(s) · {billCount} bill(s) · {newCount} new project(s)
              </span>
            ) : null}
          </div>

          {sheets.length > 0 ? (
            <div className="max-h-[50vh] overflow-auto rounded-xl border border-border/40">
              <table className="w-full text-xs">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="sticky top-0 bg-muted p-2 text-left font-medium">Sheet</th>
                    <th className="sticky top-0 bg-muted p-2 text-left font-medium">Project No.</th>
                    <th className="sticky top-0 bg-muted p-2 text-left font-medium">Project</th>
                    <th className="sticky top-0 bg-muted p-2 text-right font-medium">Project Cost</th>
                    <th className="sticky top-0 bg-muted p-2 text-right font-medium">Bills</th>
                    <th className="sticky top-0 bg-muted p-2 text-left font-medium">{results ? "Result" : "Problems"}</th>
                  </tr>
                </thead>
                <tbody>
                  {sheets.map((sheet) => {
                    const project = byNumber.get(sheet.projectNumber);
                    const result = resultFor(sheet.sheetName);
                    return (
                      <tr key={sheet.sheetName} className="border-t border-border/20 align-top">
                        <td className="p-2">{sheet.sheetName}</td>
                        <td className="p-2 whitespace-nowrap">{sheet.projectNumber}</td>
                        <td className="p-2">
                          {project ? project.name : <span className="text-primary">New — will be added as "{sheet.sheetName.trim()}"</span>}
                        </td>
                        <td className="p-2 text-right tabular-nums">
                          {sheet.projectCost ? sheet.projectCost.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "—"}
                        </td>
                        <td className="p-2 text-right tabular-nums">{sheet.rows.length}</td>
                        <td className="p-2">
                          {result ? (
                            <>
                              {result.projectAdded ? "Project added · " : ""}Added {result.added}
                              {result.skipped ? `, skipped ${result.skipped}` : ""}
                              {result.messages.length ? (
                                <ul className="mt-1 text-muted-foreground">
                                  {result.messages.map((message) => (
                                    <li key={message}>{message}</li>
                                  ))}
                                </ul>
                              ) : null}
                            </>
                          ) : sheet.errors.length ? (
                            <ul className="text-destructive">
                              {sheet.errors.map((e) => (
                                <li key={`${e.excelRow}-${e.message}`}>
                                  Row {e.excelRow}: {e.message}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={importMutation.isPending}
            onClick={() => {
              reset();
              onOpenChange(false);
            }}
          >
            Close
          </Button>
          <Button
            type="button"
            disabled={sheets.length === 0 || importMutation.isPending || Boolean(results)}
            onClick={() => importMutation.mutate()}
          >
            {importMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-1" /> Importing…
              </>
            ) : (
              `Import ${billCount} bill(s) into ${sheets.length} project(s)${newCount ? `, adding ${newCount} new` : ""}`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
