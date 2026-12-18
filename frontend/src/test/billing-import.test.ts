import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { readBillingImportFile } from "@/lib/billing-import";

const _ = "";
const file = (rows: unknown[][]) => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Sheet1");
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
};
// The client's register: a title block, headings on row 7, a TOTAL line at the bottom.
const headings = ["Date ", "RA Bill No. ", "Bill No. ", "Month ", "Basic Amount Claimed  ", "Basic Amount Passed by Client", "18% GST",
  "Total Amount ", "TDS ", "SD / Retention Money ", "GST ", "Amount to be Received ", "Chq. Amt ", "Amt Hold ", "GST Received "];
const register = (bills: unknown[][]) =>
  file([["Work Order :"], [], ["PROJECT NO. :"], ["PROJECT COST:"], [], [_, _, _, _, _, _, _, _, "Payment Received "], headings, ...bills,
    [], ["TOTAL", _, _, _, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, _]]);

describe("importing the billing register", () => {
  it("finds the headings below a title block and works out GST and totals", () => {
    const { rows, errors } = readBillingImportFile(
      register([["25/11/2025", "RA-01", "GS25260395", "june to sep-25", "45,97,008", 4378103, _, _, 437810, 0, 87562, _, 4640790, _, _]])
    );
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0].excelRow).toBe(8);
    expect(rows[0].form).toMatchObject({
      date: "2025-11-25", raBillNo: "RA-01", billNo: "GS25260395", basicAmountClaimed: "4597008", basicAmountPassed: "4378103",
      gstAmount: "788058.54", totalAmount: "5166161.54", tds: "437810", amountToReceive: "4640789.54"
    });
  });

  it("makes no blank bills from the title block, headings or TOTAL line", () => {
    expect(readBillingImportFile(register([]))).toEqual({ rows: [], errors: [] });
  });

  it("still reads a sheet whose headings are on the first row", () => {
    const { rows } = readBillingImportFile(file([headings, ["05/08/2025", "RA-12", _, _, 100000]]));
    expect(rows.map((r) => [r.form.raBillNo, r.form.totalAmount])).toEqual([["RA-12", "118000"]]);
  });

  it("says so when there is no heading row", () => {
    expect(readBillingImportFile(file([["Name", "Phone"], ["a", 1]])).errors[0].message).toMatch(/No heading row/);
  });
});

describe("the Adilabad register", () => {
  it("reads dates with dots, months stored as dates, and stops at TOTAL", () => {
    const { rows, errors } = readBillingImportFile(
      register([
        ["25.11.2025", "RA-01", "GS25260395", "June to Sep-25", 4597008, 4378103, _, _, 437810, _, 87562, _, 4640790],
        ["31.03.2026", "RA-04", "GS25260656", 46054, 1243121, 1243121, _, _, 124312.1, _, 24862.42, _, 1093947, _, 223762]
      ]).slice(0) as ArrayBuffer
    );
    expect(errors).toEqual([]);
    expect(rows.map((r) => [r.form.date, r.form.raBillNo, r.form.month])).toEqual([
      ["2025-11-25", "RA-01", "June to Sep-25"],
      ["2026-03-31", "RA-04", "Feb-26"]
    ]);
  });

  it("ignores the lines under TOTAL", () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([headings, ["02.06.2026", "RA-06", _, _, 1301396], ["TOTAL"], [_, _, _, _, _, _, _, _, _, _, _, _, 1043239.12, 0.12]]), "S");
    const { rows } = readBillingImportFile(XLSX.write(workbook, { type: "array", bookType: "xlsx" }));
    expect(rows.map((r) => r.form.raBillNo)).toEqual(["RA-06"]);
  });
});
