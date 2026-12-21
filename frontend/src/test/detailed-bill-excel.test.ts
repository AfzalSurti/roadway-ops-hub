/* eslint-disable @typescript-eslint/no-explicit-any -- the in-memory tables below stand in for Prisma */
import { describe, expect, it, vi } from "vitest";
import XLSX from "xlsx-js-style";
import { detailedBillService } from "../../../backend/src/services/detailed-bill.service";
import { buildDetailedBillWorkbook } from "@/lib/detailed-bill-excel";

const db = vi.hoisted(() => ({ contract: null as any, entries: [] as any[] }));
vi.mock("../../../backend/src/prisma/client", () => ({ prisma: {} }));
vi.mock("../../../backend/src/repositories/project.repository", () => ({ projectRepository: { findById: async () => ({ id: "p1" }) } }));
vi.mock("../../../backend/src/repositories/detailed-bill.repository", () => ({
  detailedBillRepository: {
    findContract: async () => db.contract,
    listDetailed: async () => db.entries,
    saveContract: async (_: string, data: any, items: any[]) =>
      (db.contract = { ...data, items: items.map((item, i) => ({ ...item, id: `i${i}` })) })
  }
}));
vi.mock("../../../backend/src/repositories/project-billing.repository", () => ({
  projectBillingRepository: {
    nextSortOrder: async () => db.entries.length + 1,
    findById: async (id: string) => db.entries.find((e) => e.id === id),
    create: async ({ lines, ...data }: any) => {
      const entry = { basicAmountPassed: 0, chequeAmount: 0, ...data, id: `b${db.entries.length + 1}`, lines: lines.create };
      db.entries.push(entry);
      return entry;
    }
  }
}));

// Part of RA-02 (August 2021): one Key and one Sub-Professional person, and office rent.
const items = [
  { head: "KEY_STAFF", description: "Team Leader", name: "Mr. A", rate: 150000, contractQty: 39, openingQty: 1 },
  { head: "SUB_STAFF", description: "Electrical Engineer", name: "", rate: 52500, contractQty: 7, openingQty: 0 },
  { head: "OFFICE_RENT", description: "Office", name: "", rate: 18000, contractQty: 84, openingQty: 1 }
];

describe("the bill as Excel", () => {
  it("has the summary with Key and Sub-Professional under Remuneration, and every total", async () => {
    await detailedBillService.saveContract("p1", { type: "HEAD_WISE", gstMode: "CGST_SGST", percentage: 0, openingAmount: 0, tdsPercent: 10, items } as any);
    await detailedBillService.createBill("p1", {
      date: "2021-09-01", raBillNo: "RA-02", billNo: "", month: "August 2021", contractorCost: 0,
      gstMode: "CGST_SGST", escalationPercent: 0, escalationPrevious: 0, escalationNote: "",
      lines: [{ itemId: "i0", qty: 1 }, { itemId: "i1", qty: 0.16 }, { itemId: "i2", qty: 1 }]
    } as any);
    const workbook = buildDetailedBillWorkbook({ entry: db.entries[0], contract: db.contract, previous: [] });
    expect(workbook.SheetNames).toEqual(["Summary", "Key & Sub-Prof Staff", "Support, Transport, Office"]);

    const rows = XLSX.utils.sheet_to_json<any[]>(workbook.Sheets.Summary, { header: 1, defval: "" });
    const line = (label: string) => rows.find((r) => String(r[1]).trim() === label)?.slice(2);
    expect(line("Remuneration for Local Professional Staff")).toEqual([6217500, 150000, 158400, 308400]);
    expect(line("Key Professional Staff")).toEqual([5850000, 150000, 150000, 300000]);
    expect(line("Sub-Professional Staff")).toEqual([367500, 0, 8400, 8400]);
    expect(line("Total Cost (INR)")).toEqual([7729500, 168000, 176400, 344400]);
    expect(line("Total with GST")?.[2]).toBe(db.entries[0].totalAmount);
    expect(line("Net amount payable")?.[2]).toBe(db.entries[0].amountToReceive);

    // The Summary's figures are formulas pointing at the detail sheets' totals, so the file stays live.
    const staff = XLSX.utils.sheet_to_json<any[]>(workbook.Sheets["Key & Sub-Prof Staff"], { header: 1, defval: "" });
    expect(staff.map((r) => r[0]).filter((t) => /Total/.test(t))).toEqual([
      "Sub Total - Key Professional Staff",
      "Sub Total - Sub-Professional Staff",
      "Total (Key Professional Staff + Sub-Professional Staff)"
    ]);
    const remuneration = rows.findIndex((r) => String(r[1]) === "Remuneration for Local Professional Staff") + 1;
    expect(workbook.Sheets.Summary[`E${remuneration}`].f).toMatch(/^'Key & Sub-Prof Staff'!J\d+$/);
  });

  it("adds escalation and a grand total, with GST worked out on the grand total", () => {
    const entry = { ...db.entries[0], escalationPercent: 10, escalationPrevious: 5000, escalationNote: "Escalation as per Cl. 6.2", gstMode: "IGST" };
    const sheet = buildDetailedBillWorkbook({ entry, contract: db.contract, previous: [] }).Sheets.Summary;
    const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: "" });
    const at = (label: string) => rows.findIndex((r) => String(r[1]) === label) + 1;
    const line = (label: string) => rows[at(label) - 1].slice(2);
    expect(line("Add: Escalation as per Cl. 6.2")).toEqual(["", 5000, 17640, 22640]);
    expect(line("Grand Total")).toEqual([7729500, 173000, 194040, 367040]);
    expect(line("Add: IGST @ 18%")).toEqual(["", 31140, 34927.2, 66067.2]);
    expect(sheet[`E${at("Add: IGST @ 18%")}`].f).toBe(`ROUND(E${at("Grand Total")}*18%,2)`);
    expect(sheet[`E${at("Add: Escalation as per Cl. 6.2")}`].f).toBe(`ROUND(E${at("Total Cost (INR)")}*10%,2)`);
  });

  it("makes a percentage bill", () => {
    const contract = { type: "PERCENTAGE", gstMode: "IGST", percentage: 0.414, openingAmount: 0, tdsPercent: 0, items: [] } as any;
    const entry = { raBillNo: "RA-01", billNo: "GS25260248", contractorCost: 1016347101, basicAmountClaimed: 4207677, lines: [] } as any;
    const rows = XLSX.utils.sheet_to_json<any[]>(buildDetailedBillWorkbook({ entry, contract, previous: [] }).Sheets.Bill, { header: 1, defval: "" });
    expect(rows[0][0]).toBe("TAX INVOICE");
    expect(rows.find((r) => r[1] === "Total with GST")?.[2]).toBe(4965059);
  });
});
