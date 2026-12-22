-- Our GST No. printed on a project's bills (it differs by state); blank = the requisition form's.
ALTER TABLE "Project" ADD COLUMN "billGstNumber" TEXT NOT NULL DEFAULT '';
