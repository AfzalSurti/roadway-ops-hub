-- 1% cess of the Total Amount on a bill, deducted like TDS; 0 = the bill has none.
ALTER TABLE "ProjectBillingEntry" ADD COLUMN "cess" DOUBLE PRECISION NOT NULL DEFAULT 0;
