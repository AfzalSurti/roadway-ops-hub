-- The standard quotation format of each service, filled in when that service is chosen for a new quotation.
-- CreateTable
CREATE TABLE "QuotationFormat" (
    "workCategory" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "scope" JSONB NOT NULL,
    "terms" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuotationFormat_pkey" PRIMARY KEY ("workCategory")
);
