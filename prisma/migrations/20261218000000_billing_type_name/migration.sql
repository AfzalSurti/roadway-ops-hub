-- The user's own name for a project's bill type ("Other"); blank = the standard name.
ALTER TABLE "ProjectBillingContract" ADD COLUMN "typeName" TEXT NOT NULL DEFAULT '';
