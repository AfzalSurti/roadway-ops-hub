import * as XLSX from "xlsx";

export type TpiRosterImportRow = { srNo: number | null; name: string; designation: string };

const clean = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
const isNumberLike = (value: unknown) => typeof value === "number" || /^\d+(\.0+)?$/.test(clean(value));

/**
 * Reads a staff roster sheet (first sheet). Works with a header row ("Name" / "Staff Name",
 * "Designation", optional "Sr" / "Sr No") or without one, like the TPI DATA file: per row, the first
 * number is the serial no., the first text cell is the name and the next text cell is the designation.
 */
export function readTpiRosterFile(file: ArrayBuffer): { rows: TpiRosterImportRow[]; skipped: number } {
  const workbook = XLSX.read(file, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) return { rows: [], skipped: 0 };
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null, blankrows: false });

  // Look for a header row in the first few rows.
  let nameCol = -1;
  let designationCol = -1;
  let srCol = -1;
  let headerRow = -1;
  for (let r = 0; r < Math.min(matrix.length, 10) && headerRow === -1; r += 1) {
    const cells = (matrix[r] ?? []).map((c) => clean(c).toLowerCase());
    const n = cells.findIndex((c) => c === "name" || c.includes("staff name") || c === "employee name" || c === "employee");
    if (n !== -1) {
      headerRow = r;
      nameCol = n;
      // "desig" also catches common misspellings such as "Desigantion".
      designationCol = cells.findIndex((c) => c.startsWith("desig") || c === "post" || c === "position");
      srCol = cells.findIndex((c) => /^(sr|s\.?\s*no|sr\.?\s*no|no)\b/.test(c));
    }
  }

  const rows: TpiRosterImportRow[] = [];
  let skipped = 0;
  for (let r = headerRow + 1; r < matrix.length; r += 1) {
    const cells = matrix[r] ?? [];
    let name = "";
    let designation = "";
    let srNo: number | null = null;
    if (headerRow !== -1) {
      name = clean(cells[nameCol]);
      designation = designationCol !== -1 ? clean(cells[designationCol]) : "";
      const sr = srCol !== -1 ? Number(clean(cells[srCol])) : NaN;
      srNo = Number.isFinite(sr) && sr > 0 ? Math.round(sr) : null;
    } else {
      const texts: string[] = [];
      for (const cell of cells) {
        if (cell === null || clean(cell) === "") continue;
        if (srNo === null && texts.length === 0 && isNumberLike(cell)) {
          srNo = Math.round(Number(clean(cell)));
          continue;
        }
        texts.push(clean(cell));
      }
      name = texts[0] ?? "";
      designation = texts[1] ?? "";
    }
    if (!name) {
      skipped += 1;
      continue;
    }
    rows.push({ srNo, name, designation });
  }
  return { rows, skipped };
}
