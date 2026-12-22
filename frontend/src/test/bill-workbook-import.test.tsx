/* eslint-disable @typescript-eslint/no-explicit-any -- only the fields the dialog reads */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { BillWorkbookImportDialog } from "@/components/billing/BillWorkbookImportDialog";
import { emptyBillForm } from "@/components/billing/BillFormFields";
import { api } from "@/lib/api";

const bill = (excelRow: number, raBillNo: string) => ({ excelRow, form: { ...emptyBillForm, raBillNo, basicAmountClaimed: "100" } });

vi.mock("@/lib/billing-import", () => ({
  readBillingWorkbook: () => [
    { sheetName: "443-Adilabad - Bela", projectNumber: "GSAE2501R", rows: [bill(11, "RA-01"), bill(12, "RA-02")], errors: [] },
    { sheetName: "426-MSIDC", projectNumber: "GSAE2401R", rows: [bill(11, "RA-01")], errors: [] },
    { sheetName: "264-NHAI Jammu", projectNumber: "GSAE2101R", rows: [bill(9, "RA-01")], errors: [] }
  ]
}));

it("sends each sheet's bills to its own project and skips sheets whose project is not in the system", async () => {
  const send = vi.spyOn(api, "importProjectBillingEntries").mockImplementation(async (_id, rows) => ({
    createdCount: rows.length - 1,
    failedCount: 1,
    created: [],
    errors: [{ row: 1, message: "RA-01 is already in the system, so it was skipped" }]
  }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BillWorkbookImportDialog
        open
        onOpenChange={() => undefined}
        projects={[
          { id: "p-adilabad", projectNumber: "GSAE2501R", name: "MORTH Adilabad" },
          { id: "p-jammu", projectNumber: "gsae2101r ", name: "NHAI Jammu" }
        ]}
      />
    </QueryClientProvider>
  );

  const file = new File(["x"], "AE Details.xlsx");
  Object.defineProperty(file, "arrayBuffer", { value: async () => new ArrayBuffer(1) });
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });

  expect(await screen.findByText("Not found — skipped")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Import 3 bill(s) into 2 project(s)" }));

  await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  expect(send.mock.calls.map(([id, rows]) => [id, rows.map((r: any) => r.raBillNo)])).toEqual([
    ["p-adilabad", ["RA-01", "RA-02"]],
    ["p-jammu", ["RA-01"]]
  ]);
  expect(await screen.findByText("Added 1, skipped 1", { exact: false })).toBeInTheDocument();
  expect(screen.getAllByText("Row 11: RA-01 is already in the system, so it was skipped").length).toBe(1);
});
