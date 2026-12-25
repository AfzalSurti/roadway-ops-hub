import * as XLSX from "xlsx";

export type TravelImportPerson = { name: string; designation: string };

const clean = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();

/** Names and designations from the first sheet with a "Name" column. Every other column (codes, education...) is left out. */
export function parseTravelPeople(buffer: ArrayBuffer): TravelImportPerson[] {
  const workbook = XLSX.read(buffer, { type: "array" });
  for (const sheetName of workbook.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, defval: "" });
    const headerRow = rows.findIndex((row) => row.some((cell) => /^(employee |full )?name$/i.test(clean(cell))));
    if (headerRow < 0) continue;
    const header = rows[headerRow].map(clean);
    const nameCol = header.findIndex((h) => /^(employee |full )?name$/i.test(h));
    // "Designation" is often misspelt ("Desigantion").
    const designationCol = header.findIndex((h) => /^desi/i.test(h));
    return rows
      .slice(headerRow + 1)
      .map((row) => ({ name: clean(row[nameCol]), designation: designationCol < 0 ? "" : clean(row[designationCol]) }))
      .filter((person) => person.name.length >= 2);
  }
  throw new Error('No "Name" column found in this Excel file');
}
