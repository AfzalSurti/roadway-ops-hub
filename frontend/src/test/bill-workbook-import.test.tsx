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
    { sheetName: "443-Adilabad - Bela", projectNumber: "GSAE2501R", projectCost: 0, rows: [bill(11, "RA-01"), bill(12, "RA-02")], errors: [] },
    { sheetName: "426-MSIDC ", projectNumber: "GSAE2401R", projectCost: 5000, rows: [bill(11, "RA-01")], errors: [] },
    { sheetName: "264-NHAI Jammu", projectNumber: "GSAE2101R", projectCost: 0, rows: [bill(9, "RA-01")], errors: [] }
  ]
}));

it("sends each sheet's bills to its own project, adding a project that is not in the system first", async () => {
  const send = vi.spyOn(api, "importProjectBillingEntries").mockImplementation(async (_id, rows) => ({
    createdCount: rows.length - 1,
    failedCount: 1,
    created: [],
    errors: [{ row: 1, message: "RA-01 is already in the system, so it was skipped" }]
  }));
  const register = vi
    .spyOn(api, "registerBillingProject")
    .mockResolvedValue({ id: "p-msidc", name: "426-MSIDC", projectNumber: "GSAE2401R", action: "created" });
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

  expect(await screen.findByText('New — will be added as "426-MSIDC"')).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Import 4 bill(s) into 3 project(s), adding 1 new" }));

  await waitFor(() => expect(send).toHaveBeenCalledTimes(3));
  expect(register).toHaveBeenCalledTimes(1);
  expect(register).toHaveBeenCalledWith({ projectNumber: "GSAE2401R", name: "426-MSIDC", projectCost: 5000 });
  expect(send.mock.calls.map(([id, rows]) => [id, rows.map((r: any) => r.raBillNo)])).toEqual([
    ["p-adilabad", ["RA-01", "RA-02"]],
    ["p-msidc", ["RA-01"]],
    ["p-jammu", ["RA-01"]]
  ]);
  expect(await screen.findByText("Project added", { exact: false })).toBeInTheDocument();
  expect(await screen.findByText("Added 1, skipped 1", { exact: false })).toBeInTheDocument();
  expect(screen.getAllByText("Row 11: RA-01 is already in the system, so it was skipped").length).toBe(2);
});
