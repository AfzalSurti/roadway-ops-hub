import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { BillSetupDialog } from "@/components/billing/BillSetupDialog";
import { parseBillSetup } from "@/lib/bill-setup-import";

type Rows = Array<Array<string | number | null>>;
const file = (sheets: Record<string, Rows>): ArrayBuffer => {
  const workbook = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" });
};
const _ = null;

// The client's RA-02 layout, where every head has its columns in different places.
const summary: Rows = [
  ["I.", "Remuneration for Local Professional Staff *", 57121500],
  ["II.", "Supporting Staff", 3990000],
  ["ADD:-", "SGST @ 9%", _, _, 128102],
  ["Less: ", "TDS @ 10% u/s 194-J"]
];
const staff: Rows = [
  ["I.", "Remuneration for Professional Staff"],
  ["Sl. No.", "Position", "Name", _, "Contract Amount", _, _, _, _, "Upto Previous", _, "Current", _, "Cummulative", _, "Balance"],
  ["Key Professional Staff", _, _, _, "Rate ", "MM in Cons.", "MM in Maint.", "MM", "Amount", "MM", "Amount", "MM", "Amount", "MM", "Amount", "MM", "Amount"],
  [1, "Team Leader ", "Mr. A", _, 150000, 24, 15, 39, 5850000, 1, 150000, 1, 150000, 2, 300000, 37, 5550000],
  [_, "Sub Total", _, _, _, _, _, 39, 5850000],
  ["Sub-Professional Staff"],
  [1, "Electrical Engineer", "-", _, 52500, 4, 3, 7, 367500, 0, 0, 0.16, 8400, 0.16, 8400, 6.84, 359100]
];
const others: Rows = [
  ["III. Transportation ( Fixed Rate)"],
  ["S. NO.", "Description of vehicles", "Vehicle No.", "During Constuction", "During O&M", "MM", "Rate INR", "Amount (Rs.)", "Unit", "Amount", "Unit", "Amount", "Unit", "Amount"],
  [1, "Innova", "GJ01AA0001", "1x24", 60, 84, 46750, 3927000, 1, 46750, 1, 46750, 2, 93500],
  ["IV. Duty Travel to Site:Professional & Sub-Professional Staff"],
  ["S. No.", "Trips", _, "Trips", "*Rate INR", "Amount", "Trip", "Amount", _, "Trip", "Amount", "Trip", "Amount"],
  [1, "Site to HQ for Key Professional", _, 20, 3300, 66000, 1, 3300, _, 1, 3300, 2, 6600],
  ["IX. Road Survey Equipment with Survey Party"],
  ["S. No.", "Description", "Kms", "Times", "Rate\\Per Km (Rs)", "Amount", "Unit", "Amount", "Unit", "Amount", "Unit", "Amount"],
  [1, "Network Survey Vehicle", 37.959, 8, 5500, 1670196, 0, 0, 0, 0, 0, 0],
  ["X. Contingencies"],
  ["S. No.", "Description", "Unit", _, "Amount (Rs.)", _, "Unit", "Amount", "Unit", "Amount", "Unit", "Amount"],
  [1, "Contingencies", "L.S", _, 1000000, _, 0, 0, 0, 0, 0, 0]
];
const ra02 = file({ Summary: summary, Staff: staff, Others: others });
const ra01 = file({
  Proforma: [
    [1, "Total cost incurred upto this bill :-", _, "Rs", 1007009717],
    [2, "ITF Charges (0.414%)", _, "Rs", 4169020.22838],
    [3, "Amount upto Previous RA Bill", _, "Rs", 1000],
    [_, "IGST 18%", _, "Rs", 750423.64]
  ]
});

describe("reading an RA bill Excel file", () => {
  it("finds every head's items whatever columns they are in", () => {
    const setup = parseBillSetup(ra02, "included");
    expect(setup).toMatchObject({ type: "HEAD_WISE", gstMode: "CGST_SGST", tdsPercent: 10 });
    expect(setup.items.map((i) => [i.head, i.description, i.name, i.rate, i.contractQty, i.openingQty])).toEqual([
      ["KEY_STAFF", "Team Leader", "Mr. A", 150000, 39, 2],
      ["SUB_STAFF", "Electrical Engineer", "", 52500, 7, 0.16],
      ["TRANSPORT", "Innova", "GJ01AA0001", 46750, 84, 2],
      ["DUTY_TRAVEL", "Site to HQ for Key Professional", "", 3300, 20, 2],
      ["SURVEY", "Network Survey Vehicle", "", 5500, 303.672, 0],
      ["CONTINGENCIES", "Contingencies", "", 1000000, 1, 0]
    ]);
  });

  it("leaves this file's own bill out when it is still to be made", () => {
    expect(parseBillSetup(ra02, "before").items.map((i) => i.openingQty)).toEqual([1, 0, 1, 1, 0, 0]);
  });

  it("does not count a head twice when the file has an old copy of a sheet", () => {
    expect(parseBillSetup(file({ Old: staff, Staff: staff }), "before").items).toHaveLength(2);
  });

  it("reads a percentage bill", () => {
    const common = { type: "PERCENTAGE", gstMode: "IGST", percentage: 0.414, tdsPercent: 0, items: [] };
    expect(parseBillSetup(ra01, "included")).toEqual({ ...common, openingAmount: 4169020.23 });
    expect(parseBillSetup(ra01, "before")).toEqual({ ...common, openingAmount: 1000 });
  });

  it("says so when the file is something else", () => {
    expect(() => parseBillSetup(file({ A: [["Name", "Phone"], [1, "x"]] }), "included")).toThrow("No staff");
  });
});

it("fills the setup boxes from the chosen file", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BillSetupDialog open onOpenChange={() => {}} projectId="p1" contract={null} entries={[]} />
    </QueryClientProvider>
  );
  const chosen = Object.assign(new File([], "RA-02.xlsx"), { arrayBuffer: async () => ra02 });
  fireEvent.change(screen.getByLabelText("RA bill Excel file"), { target: { files: [chosen] } });
  expect(await screen.findByLabelText("Rate, Team Leader")).toHaveValue(150000);
  expect(screen.getByLabelText("Already billed, Electrical Engineer")).toHaveValue(0.16);
});
