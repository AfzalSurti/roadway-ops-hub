-- RA bills worked out from a per-project setup: heads of rate x quantity, or a % of the contractor's cost.
-- CreateEnum
CREATE TYPE "BillingContractType" AS ENUM ('HEAD_WISE', 'PERCENTAGE');

-- CreateEnum
CREATE TYPE "BillingGstMode" AS ENUM ('CGST_SGST', 'IGST');

-- AlterTable
ALTER TABLE "ProjectBillingEntry" ADD COLUMN     "contractorCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "isDetailed" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ProjectBillingContract" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "type" "BillingContractType" NOT NULL,
    "gstMode" "BillingGstMode" NOT NULL DEFAULT 'CGST_SGST',
    "percentage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "openingAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tdsPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectBillingContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectBillingItem" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "head" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "rate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "contractQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "openingQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProjectBillingItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectBillingLine" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "qty" DOUBLE PRECISION NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "ProjectBillingLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectBillingContract_projectId_key" ON "ProjectBillingContract"("projectId");

-- CreateIndex
CREATE INDEX "ProjectBillingItem_contractId_sortOrder_idx" ON "ProjectBillingItem"("contractId", "sortOrder");

-- CreateIndex
CREATE INDEX "ProjectBillingLine_itemId_idx" ON "ProjectBillingLine"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectBillingLine_entryId_itemId_key" ON "ProjectBillingLine"("entryId", "itemId");

-- AddForeignKey
ALTER TABLE "ProjectBillingContract" ADD CONSTRAINT "ProjectBillingContract_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectBillingItem" ADD CONSTRAINT "ProjectBillingItem_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "ProjectBillingContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectBillingLine" ADD CONSTRAINT "ProjectBillingLine_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "ProjectBillingEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectBillingLine" ADD CONSTRAINT "ProjectBillingLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ProjectBillingItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

