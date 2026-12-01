-- A person's EOT man-months can now be split between Construction and DLP, instead of all following
-- the project's single "EOT extends" setting. mmEot stays as their total.
ALTER TABLE "SubStaffAssignment" ADD COLUMN "mmEotConstruction" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "mmEotDlp" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- Existing EOT MM goes to whichever side it was already counted on.
UPDATE "SubStaffAssignment" SET "mmEotConstruction" = "mmEot" WHERE "eotAppliesTo" = 'CONSTRUCTION' AND "mmEot" <> 0;
UPDATE "SubStaffAssignment" SET "mmEotDlp" = "mmEot" WHERE "eotAppliesTo" = 'DLP' AND "mmEot" <> 0;
