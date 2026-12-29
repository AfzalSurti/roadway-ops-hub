-- AlterTable
ALTER TABLE "User" ADD COLUMN "quotationCategory" TEXT;

-- CreateTable
CREATE TABLE "DesignEstimate" (
    "id" TEXT NOT NULL,
    "nameOfWork" TEXT NOT NULL,
    "partyName" TEXT NOT NULL DEFAULT '',
    "partyAddress" TEXT NOT NULL DEFAULT '',
    "department" TEXT NOT NULL DEFAULT '',
    "state" TEXT NOT NULL DEFAULT '',
    "lengthKm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "data" JSONB NOT NULL,
    "estimatedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "quotedFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "quotationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DesignEstimate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DesignEstimate_quotationId_key" ON "DesignEstimate"("quotationId");

-- AddForeignKey
ALTER TABLE "DesignEstimate" ADD CONSTRAINT "DesignEstimate_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
