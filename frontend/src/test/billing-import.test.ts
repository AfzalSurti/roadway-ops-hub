import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { readBillingImportFile, readBillingWorkbook } from "@/lib/billing-import";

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

  it("takes the 1% Cess column off the amount to receive, only on bills that have it", () => {
    const { rows } = readBillingImportFile(
      file([["RA Bill No.", "Basic Amount Claimed", "Total Amount", "TDS", "1% Cess"], ["RA-01", 1000, 1180, 100, 11.8], ["RA-02", 1000, 1180, 100, _]])
    );
    expect(rows.map((r) => [r.form.raBillNo, r.form.addCess, r.form.cess, r.form.amountToReceive])).toEqual([
      ["RA-01", "yes", "11.8", "1068.2"],
      ["RA-02", "", "", "1080"]
    ]);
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

describe("a workbook with one register per project (AE Details)", () => {
  const aeHeadings = [...headings, "Difference", "Cr.Note", "GST"];
  const sheet = (projectNumber: string, bills: unknown[][], foot: unknown[][] = [["TOTAL :"]]) =>
    XLSX.utils.aoa_to_sheet([["Work Order :"], [_, "443-Adilabad-Bela"], ["PROJECT NO. :", projectNumber], [], aeHeadings, ...bills, ...foot]);
  const workbook = () => {
    const book = XLSX.utils.book_new();
    // The summary lists every project below its headings, so it must not be read as a register.
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["AE PROJECTS SUMMARY"], aeHeadings.slice(4), [1, "GSAE1802R", 100]]), "AE-SUMMARY");
    XLSX.utils.book_append_sheet(
      book,
      sheet("GSAE2501R", [
        // The register's own figures (a 1% cess taken off) and a second GST beside Difference.
        ["25.11.2025", "RA-01", "GS25260395", "June to Sep-25", 1000, 1000, 180, 1180, 100, _, 20, 1050, 1000, 50, _, 5, 99, 777, "Total Diff"],
        ["23..05.2026", "RA-02", _, _, 500, 500, 90, 590, 50, _, 10, 530, _, 530]
      ]),
      "443-Adilabad - Bela"
    );
    XLSX.utils.book_append_sheet(
      book,
      sheet("gsae2101r", [["01.01.2024", "RA-01", _, _, 10], ["TOTAL (A)", _, _, _, 10], ["01.02.2024", "RA-02", _, _, 20]], [
        ["GRAND TOTAL (A) + (B)", _, _, _, 30],
        ["13.05.2025", "RA-99", _, _, 5]
      ]),
      "264-NHAI Jammu"
    );
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Work Order :"], ["PROJECT NO. :"], aeHeadings]), "FORMAT");
    return XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  };

  it("reads every project sheet with its project number and leaves the summary and format sheets out", () => {
    const sheets = readBillingWorkbook(workbook());
    expect(sheets.map((s) => [s.sheetName, s.projectNumber, s.rows.length, s.errors])).toEqual([
      ["443-Adilabad - Bela", "GSAE2501R", 2, []],
      ["264-NHAI Jammu", "GSAE2101R", 2, []]
    ]);
  });

  it("copies the register's own figures, keeps the first GST column and reads a doubled dot in a date", () => {
    const [adilabad] = readBillingWorkbook(workbook());
    expect(adilabad.rows[0].form).toMatchObject({
      gstAmount: "180", totalAmount: "1180", gstDeduction: "20", amountToReceive: "1050", chequeAmount: "1000", amountHold: "50"
    });
    expect(adilabad.rows[1].form.date).toBe("2026-05-23");
  });

  it("skips a part total between two blocks of bills and stops at the grand total", () => {
    const [, jammu] = readBillingWorkbook(workbook());
    expect(jammu.rows.map((r) => r.form.raBillNo)).toEqual(["RA-01", "RA-02"]);
  });
});
