-- Quotations we give to clients or get from vendors, the work order that follows each, and the QUOTATION login.
-- CreateEnum
CREATE TYPE "QuotationDirection" AS ENUM ('OUTGOING', 'INCOMING');

-- CreateEnum
CREATE TYPE "QuotationStatus" AS ENUM ('DRAFT', 'SENT', 'WON', 'LOST');

-- CreateEnum
CREATE TYPE "QuotationOrderType" AS ENUM ('LOI', 'WORK_ORDER');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'QUOTATION';

-- CreateTable
CREATE TABLE "Quotation" (
    "id" TEXT NOT NULL,
    "direction" "QuotationDirection" NOT NULL,
    "quotationNo" TEXT NOT NULL,
    "quotationDate" TIMESTAMP(3) NOT NULL,
    "companyCode" TEXT NOT NULL DEFAULT 'G',
    "workCategory" TEXT NOT NULL,
    "nameOfWork" TEXT NOT NULL,
    "department" TEXT NOT NULL DEFAULT '',
    "state" TEXT NOT NULL DEFAULT '',
    "district" TEXT NOT NULL DEFAULT '',
    "projectLengthKm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "partyName" TEXT NOT NULL,
    "partyAddress" TEXT NOT NULL DEFAULT '',
    "partyPincode" TEXT NOT NULL DEFAULT '',
    "partyGstNumber" TEXT NOT NULL DEFAULT '',
    "contactName" TEXT NOT NULL DEFAULT '',
    "contactNumber" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "fees" JSONB NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "gstPercent" DOUBLE PRECISION NOT NULL DEFAULT 18,
    "scope" JSONB NOT NULL,
    "terms" JSONB NOT NULL,
    "status" "QuotationStatus" NOT NULL DEFAULT 'DRAFT',
    "attachmentUrl" TEXT,
    "remarks" TEXT NOT NULL DEFAULT '',
    "tenderBidId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationWorkOrder" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "type" "QuotationOrderType" NOT NULL DEFAULT 'WORK_ORDER',
    "orderNo" TEXT NOT NULL,
    "orderDate" TIMESTAMP(3) NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "gstPercent" DOUBLE PRECISION NOT NULL DEFAULT 18,
    "scope" JSONB NOT NULL,
    "terms" JSONB NOT NULL,
    "letterUrl" TEXT,
    "remarks" TEXT NOT NULL DEFAULT '',
    "linkedProjectId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuotationWorkOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Quotation_direction_quotationDate_idx" ON "Quotation"("direction", "quotationDate");

-- CreateIndex
CREATE INDEX "Quotation_tenderBidId_idx" ON "Quotation"("tenderBidId");

-- CreateIndex
CREATE UNIQUE INDEX "QuotationWorkOrder_quotationId_key" ON "QuotationWorkOrder"("quotationId");

-- CreateIndex
CREATE INDEX "QuotationWorkOrder_linkedProjectId_idx" ON "QuotationWorkOrder"("linkedProjectId");

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_tenderBidId_fkey" FOREIGN KEY ("tenderBidId") REFERENCES "TenderBid"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationWorkOrder" ADD CONSTRAINT "QuotationWorkOrder_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationWorkOrder" ADD CONSTRAINT "QuotationWorkOrder_linkedProjectId_fkey" FOREIGN KEY ("linkedProjectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

