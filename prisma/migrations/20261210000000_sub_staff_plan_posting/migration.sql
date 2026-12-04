-- Posting a month's confirmed attendance into Used MM: how much MM it added, when, and the billing
-- dates it replaced (for Undo).
ALTER TABLE "SubStaffInputPlan" ADD COLUMN "postedMm" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "postedAt" TIMESTAMP(3),
ADD COLUMN "prevLastBilledMonth" TIMESTAMP(3),
ADD COLUMN "prevLastBilledDate" TIMESTAMP(3);
