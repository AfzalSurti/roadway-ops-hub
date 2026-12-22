/* eslint-disable @typescript-eslint/no-explicit-any -- only the fields the dialogs read */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import XLSX from "xlsx-js-style";
import { BillSummaryDialog } from "@/components/billing/BillSummaryDialog";
import { BillToCard } from "@/components/billing/BillToCard";
import { api } from "@/lib/api";
import { buildDetailedBillWorkbook } from "@/lib/detailed-bill-excel";
import * as pdf from "@/lib/detailed-bill-pdf";

const project = { id: "p1", name: "Adilabad", designation: "Executive Engineer", department: "", billingName: "R&B", addressWithPincode: "Hyderabad" } as any;
const contract = {
  type: "HEAD_WISE", gstMode: "CGST_SGST", percentage: 0, openingAmount: 0, tdsPercent: 10,
  items: [{ id: "i0", head: "KEY_STAFF", description: "Team Leader", name: "", rate: 1000, contractQty: 100, openingQty: 0 }]
} as any;
const entry = {
  id: "b1", isDetailed: true, sortOrder: 1, raBillNo: "RA-10", billNo: "", month: "", basicAmountClaimed: 10000, basicAmountPassed: 0, chequeAmount: 0,
  gstMode: null, escalationPercent: 0, escalationPrevious: 0, escalationNote: "", lines: [{ itemId: "i0", name: "", qty: 10, amount: 10000 }]
} as any;
const show = (ui: JSX.Element) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

beforeEach(() => {
  vi.restoreAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:bill");
  URL.revokeObjectURL = vi.fn();
});

it("edits the name and address on the Billing page, starting from the project's details", async () => {
  const save = vi.spyOn(api, "saveBillDetails").mockResolvedValue({ billTo: "", gstNumber: "" });
  show(<BillToCard project={{ ...project, gstNumber: "24AADCG0367L1ZM" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  const box = screen.getByLabelText(/Bill To/);
  expect(box).toHaveValue("Executive Engineer\nR&B\nHyderabad");
  const gst = screen.getByLabelText(/Our GST No/);
  expect(gst).toHaveValue("24AADCG0367L1ZM");
  fireEvent.change(box, { target: { value: "The Chief Engineer\nHyderabad" } });
  fireEvent.change(gst, { target: { value: "36AADCG0367L1ZX" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith("p1", { billTo: "The Chief Engineer\nHyderabad", gstNumber: "36AADCG0367L1ZX" })
  );
});

it("previews first, then saves a changed address before downloading; a failed save downloads nothing", async () => {
  const save = vi.spyOn(api, "saveBillDetails").mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ billTo: "", gstNumber: "" });
  const download = vi.spyOn(pdf, "downloadDetailedBillPdf").mockImplementation(() => {});
  show(<BillSummaryDialog entry={entry} contract={contract} entries={[entry]} project={project} onClose={() => {}} onEdit={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Preview & Download" }));
  expect(await screen.findByTitle("Bill preview")).toHaveAttribute("src", "blob:bill#toolbar=0");

  fireEvent.change(screen.getByLabelText(/To \(name and address\)/), { target: { value: "The Chief Engineer" } });
  fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByRole("button", { name: "Download PDF" })).toBeEnabled());
  expect(download).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Download PDF" }));
  await waitFor(() => expect(download).toHaveBeenCalled());
  expect(download.mock.calls[0][0].project?.billTo).toBe("The Chief Engineer");
  expect(save).toHaveBeenLastCalledWith("p1", { billTo: "The Chief Engineer", gstNumber: "" });
});

it("prints the saved address line by line, and the site's GST No., in both the PDF and the Excel", () => {
  const params = {
    entry,
    contract,
    previous: [],
    project: { ...project, billTo: "The Chief Engineer\nErrum Manzil", gstNumber: "24AADCG0367L1ZM", billGstNumber: "36AADCG0367L1ZX" }
  };
  const rows = XLSX.utils.sheet_to_json<any[]>(buildDetailedBillWorkbook(params).Sheets.Summary, { header: 1, defval: "" }).map((r) => r[0]);
  expect(rows.slice(rows.indexOf("To,") + 1, rows.indexOf("To,") + 3)).toEqual(["The Chief Engineer", "Errum Manzil"]);
  expect(rows).not.toContain("Executive Engineer");
  expect(XLSX.utils.sheet_to_json<any[]>(buildDetailedBillWorkbook(params).Sheets.Summary, { header: 1, defval: "" }).flat()).toContain(
    "GST No: 36AADCG0367L1ZX"
  );
  const text = pdf.buildDetailedBillPdf(params).output();
  expect(text).toContain("(GST No: 36AADCG0367L1ZX) Tj");
  expect(text).toContain("(The Chief Engineer) Tj");
  expect(text).toContain("(Errum Manzil) Tj");
  expect(text).not.toContain("Executive Engineer");
});

it("prints the client's bill format, with the MM totals on the detail pages", () => {
  const two = {
    ...contract,
    gstMode: "IGST",
    items: [
      ...contract.items,
      { id: "i1", head: "KEY_STAFF", description: "Bridge Engineer", name: "", rate: 43875, contractQty: 24, openingQty: 14.73 }
    ]
  };
  const bill = { ...entry, gstMode: null, escalationPercent: 10, escalationPrevious: 838346.75, lines: [...entry.lines, { itemId: "i1", name: "", qty: 3, amount: 131625 }] };
  const text = pdf.buildDetailedBillPdf({ entry: bill, contract: two, previous: [], project }).output();
  for (const shown of [
    "Project Name :-",
    "Consultant Name:",
    "TAXES AND DUTIES",
    "ADD:-",
    "IGST @ 18%",
    "Total Cost including Taxes(INR)",
    "Authorised Signatory",
    // Till last invoice: 43,875 x 14.73 = 6,46,278.75, kept to the paise.
    "6,46,278.75",
    // MM totals of the Total row: contract 124, till last 14.73, this bill 13, cumulative 27.73.
    "124.00",
    "27.73"
  ]) {
    // The PDF escapes brackets inside its text.
    expect(text).toContain(`(${shown.replace(/[()]/g, "\\$&")}) Tj`);
  }
  expect(text).not.toMatch(/\(Less: TDS|\(Net amount/);
});
