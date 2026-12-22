/**
 * Imports a billing workbook (one bill register per project, like the AE Details file) that was saved as
 * JSON, without the browser. It does exactly what Billing → Import All Projects does: a project not in the
 * system yet is added with its sheet's name and cost, then its bills are added; bills already in the
 * system are skipped by RA bill number, so running it twice adds nothing twice.
 *
 *   node backend/dist/scripts/import-billing-json.js ae-billing-import.json
 */
import { readFileSync } from "node:fs";
import { prisma } from "../prisma/client.js";
import { projectBillingService } from "../services/project-billing.service.js";
import { registerProjectSchema, upsertBillingEntrySchema } from "../validators/project-billing.validator.js";

type Sheet = { sheetName: string; projectNumber: string; projectCost: number; rows: unknown[] };

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Give the JSON file: node backend/dist/scripts/import-billing-json.js ae-billing-import.json");
  const sheets = JSON.parse(readFileSync(file, "utf8")) as Sheet[];

  let projectsAdded = 0;
  let billsAdded = 0;
  let billsSkipped = 0;
  for (const sheet of sheets) {
    // The same checks the server makes when the Import button sends these.
    const projectInput = registerProjectSchema.parse({
      projectNumber: sheet.projectNumber,
      name: sheet.sheetName,
      projectCost: sheet.projectCost
    });
    const rows = sheet.rows.map((row) => upsertBillingEntrySchema.parse(row));

    const project = await projectBillingService.registerProject(projectInput);
    if (project.action !== "existing") projectsAdded += 1;
    const result = rows.length
      ? await projectBillingService.bulkImport(project.id, rows)
      : { createdCount: 0, failedCount: 0, errors: [] as Array<{ row: number; message: string }> };
    billsAdded += result.createdCount;
    billsSkipped += result.failedCount;

    const projectNote = project.action === "created" ? "project added" : project.action === "completed" ? "project completed" : "project found";
    console.log(`${project.projectNumber}  ${project.name}: ${projectNote}, ${result.createdCount} bill(s) added, ${result.failedCount} skipped`);
    for (const error of result.errors) {
      if (!/already in the system/.test(error.message)) console.log(`    bill ${error.row}: ${error.message}`);
    }
  }
  console.log(`\nDone: ${projectsAdded} project(s) added, ${billsAdded} bill(s) added, ${billsSkipped} skipped (already there).`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
