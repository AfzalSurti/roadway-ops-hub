-- The options (flights, trains, hotels...) the Travel Desk gives the HOD to choose from.

-- CreateTable
CREATE TABLE "TravelOption" (
    "id" TEXT NOT NULL,
    "travelRequestId" TEXT NOT NULL,
    "srNo" INTEGER NOT NULL,
    "mode" "TravelMode" NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT NOT NULL DEFAULT '',
    "amount" DOUBLE PRECISION NOT NULL,
    "link" TEXT NOT NULL DEFAULT '',
    "isSelected" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TravelOption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TravelOption_travelRequestId_idx" ON "TravelOption"("travelRequestId");

-- AddForeignKey
ALTER TABLE "TravelOption" ADD CONSTRAINT "TravelOption_travelRequestId_fkey" FOREIGN KEY ("travelRequestId") REFERENCES "TravelRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
