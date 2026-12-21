-- Each RA bill picks its own GST (blank = the Bill Setup's) and carries the contract's escalation.
ALTER TABLE "ProjectBillingEntry" ADD COLUMN "gstMode" "BillingGstMode",
ADD COLUMN "escalationPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "escalationPrevious" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "escalationNote" TEXT NOT NULL DEFAULT '';
