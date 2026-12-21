-- The "To," name and address printed on every bill of a project; blank = the project's own details.
ALTER TABLE "Project" ADD COLUMN "billTo" TEXT NOT NULL DEFAULT '';
