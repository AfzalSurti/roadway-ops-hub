/* eslint-disable @typescript-eslint/no-explicit-any -- the in-memory tables below stand in for Prisma */
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as server from "../../../backend/src/utils/bill-calc";
import { detailedBillService } from "../../../backend/src/services/detailed-bill.service";
import { projectBillingService } from "../../../backend/src/services/project-billing.service";
import * as browser from "@/lib/detailed-bill";
import type { BillingContract, BillingHead, ProjectBillingEntry } from "@/lib/domain";

// A stand-in for the database: the real services run, only the tables are in memory.
const db = vi.hoisted(() => ({ contract: null as any, entries: [] as any[] }));
vi.mock("../../../backend/src/prisma/client", () => ({ prisma: {} }));
vi.mock("../../../backend/src/repositories/project.repository", () => ({
  projectRepository: { findById: async () => ({ id: "p1" }) }
}));
vi.mock("../../../backend/src/repositories/detailed-bill.repository", () => ({
  detailedBillRepository: {
    findContract: async () => db.contract,
    listDetailed: async () => db.entries.filter((e) => e.isDetailed),
    saveContract: async (_projectId: string, data: any, items: any[]) =>
      (db.contract = { ...data, items: items.map((item, i) => ({ ...item, id: item.id ?? `i${i}` })) })
  }
}));
vi.mock("../../../backend/src/repositories/project-billing.repository", () => ({
  projectBillingRepository: {
    nextSortOrder: async () => db.entries.length + 1,
    findById: async (id: string) => db.entries.find((e) => e.id === id) ?? null,
    create: async ({ lines, ...data }: any) => {
      const entry = { basicAmountPassed: 0, chequeAmount: 0, sdRetention: 0, gstDeduction: 0, ...data, id: `b${db.entries.length + 1}`, lines: lines.create };
      db.entries.push(entry);
      return entry;
    },
    update: async (id: string, { lines, ...data }: any) =>
      Object.assign(db.entries.find((e) => e.id === id), data, lines ? { lines: lines.create } : {}),
    delete: async (id: string) => (db.entries = db.entries.filter((e) => e.id !== id))
  }
}));

// NHAI "RA-02 Aug-21.xls": [head, description, rate, contract qty, July qty, August qty]
const RA02: Array<[BillingHead, string, number, number, number, number]> = [
  ["KEY_STAFF", "Team Leader", 150000, 39, 1, 1],
  ["KEY_STAFF", "RE Cum Highway Engineer", 105000, 84, 1, 1],
  ["KEY_STAFF", "Bridge Engineer", 135000, 39, 1, 1],
  ["KEY_STAFF", "Senior Pavement Specialist", 265000, 24, 1, 1],
  ["KEY_STAFF", "Senior Quality Expert", 297000, 24, 1, 1],
  ["KEY_STAFF", "Road Safety Expert", 200000, 23, 0, 0],
  ["SUB_STAFF", "Survey Engineer", 65000, 34, 1, 1],
  ["SUB_STAFF", "Assistant Highway Engineer 1", 90000, 24, 1, 1],
  ["SUB_STAFF", "Assistant Highway Engineer 2", 45000, 84, 0, 0],
  ["SUB_STAFF", "CAD Expert", 62500, 12, 0, 0],
  ["SUB_STAFF", "Environmental Engineer", 52500, 6, 0, 0],
  ["SUB_STAFF", "Assistant Bridge Engineer", 90000, 24, 1, 1],
  ["SUB_STAFF", "Asst Quality Engineer 1", 90000, 24, 0, 0],
  ["SUB_STAFF", "Asst Quality Engineer 2", 90000, 24, 0, 0],
  ["SUB_STAFF", "Electrical Engineer", 52500, 7, 0, 0.16],
  ["SUB_STAFF", "HTMS / Toll Expert", 80000, 3, 0, 0],
  ["SUB_STAFF", "Quantity Surveyor", 48000, 32, 1, 1],
  ["SUB_STAFF", "Horticulture Expert", 35000, 36, 0, 0],
  ["SUPPORT_STAFF", "Office Manager", 15000, 84, 1, 1],
  ["SUPPORT_STAFF", "Accountant", 15000, 84, 1, 1],
  ["SUPPORT_STAFF", "Computer operator", 10000, 84, 1, 1],
  ["SUPPORT_STAFF", "Office Boy", 7500, 84, 1, 1],
  ["TRANSPORT", "Innova Crysta", 46750, 84, 1, 1],
  ["TRANSPORT", "Scorpio", 38500, 84, 1, 1],
  ["DUTY_TRAVEL", "Site to NHAI HQ", 13200, 20, 0, 0],
  ["DUTY_TRAVEL", "Site to Regional Office", 3300, 20, 1, 1],
  ["OFFICE_RENT", "Office", 18000, 84, 1, 1],
  ["OFFICE_SUPPLIES", "Office Supplies", 2500, 84, 1, 1],
  ["OFFICE_SUPPLIES", "Drafting Supplies", 2500, 84, 1, 1],
  ["OFFICE_SUPPLIES", "Computer Running Costs", 2500, 84, 1, 1],
  ["OFFICE_SUPPLIES", "Communication", 750, 84, 1, 1],
  ["FURNITURE", "Furniture rental", 7100, 84, 1, 1],
  ["REPORTS", "Monthly Report", 550, 252, 1, 1],
  ["REPORTS", "Quarterly Report", 1650, 42, 0, 0],
  ["REPORTS", "Other reports", 2750, 15, 0, 0],
  ["SURVEY", "Network Survey Vehicle", 5500, 303.672, 0, 0],
  ["SURVEY", "FWD", 6000, 151.836, 0, 0],
  ["SURVEY", "Bridge Inspection", 6000, 303.672, 0, 0],
  ["SURVEY", "Road Signs", 1500, 303.672, 0, 0],
  ["CONTINGENCIES", "Contingencies", 1000000, 1, 0, 0]
];

const headWise = {
  type: "HEAD_WISE" as const,
  gstMode: "CGST_SGST" as const,
  percentage: 0,
  openingAmount: 0,
  tdsPercent: 10,
  items: RA02.map(([head, description, rate, contractQty]) => ({ head, description, name: "", rate, contractQty, openingQty: 0 }))
};
const percentage = { type: "PERCENTAGE" as const, gstMode: "IGST" as const, percentage: 0.414, openingAmount: 0, tdsPercent: 0, items: [] };
const bill = (patch: object) => ({ date: "2021-09-01", raBillNo: "RA", billNo: "", month: "", contractorCost: 0, lines: [], ...patch });
const month = (column: 4 | 5) => bill({ lines: RA02.map((row, i) => ({ itemId: `i${i}`, qty: row[column] })) });

beforeEach(() => {
  db.contract = null;
  db.entries = [];
});

describe("RA-02 (head-wise bill)", () => {
  beforeEach(async () => {
    await detailedBillService.saveContract("p1", headWise);
    await detailedBillService.createBill("p1", month(4));
    await detailedBillService.createBill("p1", month(5));
  });

  it("gives the same totals as the client's file", () => {
    expect(db.entries[0]).toMatchObject({ basicAmountClaimed: 1414950 });
    expect(db.entries[1]).toMatchObject({
      basicAmountClaimed: 1423350,
      gstAmount: 256204,
      totalAmount: 1679554,
      tds: 142340,
      amountToReceive: 1537214
    });
    expect(db.entries[1].lines).toHaveLength(24);
  });

  it("shows Remuneration as Key + Sub-Professional, with every person under it", () => {
    const entries = db.entries as ProjectBillingEntry[];
    const { heads, total } = browser.buildBillSummary(
      db.contract as BillingContract,
      browser.earlierBills(entries, entries[1]),
      entries[1].lines
    );
    expect(heads.map((h) => [h.no, h.amount.contract, h.amount.previous, h.amount.current, h.amount.cumulative])).toEqual([
      ["I", 57121500, 1245000, 1253400, 2498400],
      ["II", 3990000, 47500, 47500, 95000],
      ["III", 7161000, 85250, 85250, 170500],
      ["IV", 330000, 3300, 3300, 6600],
      ["V", 1512000, 18000, 18000, 36000],
      ["VI", 693000, 8250, 8250, 16500],
      ["VII", 596400, 7100, 7100, 14200],
      ["VIII", 249150, 550, 550, 1100],
      ["IX", 4858752, 0, 0, 0],
      ["X", 1000000, 0, 0, 0]
    ]);
    expect(heads[0].groups.map((g) => [g.label, g.items.length, g.amount.current])).toEqual([
      ["Key Professional Staff", 6, 952000],
      ["Sub-Professional Staff", 12, 301400]
    ]);
    expect(heads[0].groups[0].items[0].qty).toEqual({ contract: 39, previous: 1, current: 1, cumulative: 2, balance: 37 });
    expect(total).toEqual({ contract: 77511802, previous: 1414950, current: 1423350, cumulative: 2838300, balance: 74673502 });
  });

  it("refuses more than the contract has left", async () => {
    await expect(detailedBillService.createBill("p1", bill({ lines: [{ itemId: "i0", qty: 37.5 }] }))).rejects.toThrow("only 37 left");
  });

  it("only lets the latest, unpaid bill change", async () => {
    await expect(detailedBillService.updateBill("b1", month(4))).rejects.toThrow("latest bill");
    await expect(projectBillingService.remove("b1")).rejects.toThrow("latest bill");
    await expect(projectBillingService.update("b2", { basicAmountClaimed: 5 })).rejects.toThrow("comes from its details");
    await detailedBillService.updateBill("b2", bill({ lines: [{ itemId: "i0", qty: 0.5 }] }));
    expect(db.entries[1]).toMatchObject({ basicAmountClaimed: 75000, totalAmount: 88500 });
    db.entries[1].basicAmountPassed = 75000;
    await expect(detailedBillService.updateBill("b2", month(5))).rejects.toThrow("already passed");
  });

  it("keeps billed items as they were billed", async () => {
    const changed = (patch: object) => ({ ...headWise, items: db.contract.items.map((i: any, n: number) => (n ? i : { ...i, ...patch })) });
    await expect(detailedBillService.saveContract("p1", changed({ rate: 1 }))).rejects.toThrow("rate can't change");
    await expect(detailedBillService.saveContract("p1", { ...headWise, items: db.contract.items.slice(1) })).rejects.toThrow("can't be removed");
    await expect(detailedBillService.saveContract("p1", { ...headWise, gstMode: "IGST" })).rejects.toThrow("can't change");
    await detailedBillService.saveContract("p1", changed({ name: "New person" }));
    expect(db.contract.items[0].name).toBe("New person");
  });
});

describe("RA-01 (percentage bill)", () => {
  it("gives the same totals as the client's proforma and tax invoice", async () => {
    await detailedBillService.saveContract("p1", percentage);
    await detailedBillService.createBill("p1", bill({ contractorCost: 1007009717 }));
    expect(db.entries[0]).toMatchObject({ basicAmountClaimed: 4169020.23, gstAmount: 750423.64, totalAmount: 4919444 });
    await detailedBillService.updateBill("b1", bill({ contractorCost: 1016347101 }));
    expect(db.entries[0]).toMatchObject({ basicAmountClaimed: 4207677, gstAmount: 757381.86, totalAmount: 4965059, tds: 0 });
  });

  it("takes off what was billed before", async () => {
    await detailedBillService.saveContract("p1", { ...percentage, openingAmount: 1000 });
    await detailedBillService.createBill("p1", bill({ contractorCost: 1000000 }));
    await detailedBillService.createBill("p1", bill({ contractorCost: 1500000 }));
    expect(db.entries.map((e) => e.basicAmountClaimed)).toEqual([3140, 2070]);
    await expect(detailedBillService.createBill("p1", bill({ contractorCost: 1500000 }))).rejects.toThrow("Nothing to bill");
  });
});

it("previews in the browser exactly what the server saves", () => {
  for (const basic of [0, 550, 1414950, 1423350, 4169020.23, 4207677, 12345.67]) {
    expect(browser.gstOn(basic, "IGST")).toEqual(server.gstOn(basic, "IGST"));
    expect(browser.gstOn(basic, "CGST_SGST")).toEqual(server.gstOn(basic, "CGST_SGST"));
    expect(browser.tdsOn(basic, 10)).toBe(server.tdsOn(basic, 10));
    expect(browser.itemAmount(basic, 0.16)).toBe(server.itemAmount(basic, 0.16));
    expect(browser.percentageAmount(basic, 0.414)).toBe(server.percentageAmount(basic, 0.414));
  }
});
