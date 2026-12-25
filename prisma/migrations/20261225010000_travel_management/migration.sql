-- CreateEnum
CREATE TYPE "TravelRequestStatus" AS ENUM ('DRAFT', 'PENDING_COORDINATOR', 'PENDING_ADMIN', 'PENDING_HOD', 'APPROVED', 'BOOKED', 'REJECTED', 'CHANGES_REQUESTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TravelJourneyTime" AS ENUM ('MORNING', 'EVENING');

-- CreateEnum
CREATE TYPE "TravelMode" AS ENUM ('FLIGHT', 'TRAIN', 'BUS', 'CAB', 'HOTEL');

-- CreateEnum
CREATE TYPE "TravelAction" AS ENUM ('SUBMITTED', 'FORWARDED', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED', 'BOOKED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'COORDINATOR';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "department" TEXT,
ADD COLUMN     "designation" TEXT,
ADD COLUMN     "employeeCode" TEXT,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "travelCoordinatorId" TEXT,
ADD COLUMN     "username" TEXT;

-- CreateTable
CREATE TABLE "TravelRequest" (
    "id" TEXT NOT NULL,
    "requestNo" TEXT,
    "employeeId" TEXT NOT NULL,
    "coordinatorId" TEXT,
    "status" "TravelRequestStatus" NOT NULL DEFAULT 'DRAFT',
    "fromPlace" TEXT NOT NULL,
    "toPlace" TEXT NOT NULL,
    "journeyDate" TIMESTAMP(3) NOT NULL,
    "journeyTime" "TravelJourneyTime" NOT NULL,
    "persons" INTEGER NOT NULL,
    "mode" "TravelMode" NOT NULL,
    "bookingFor" TEXT NOT NULL DEFAULT '',
    "projectNumber" TEXT NOT NULL DEFAULT '',
    "purpose" TEXT NOT NULL,
    "isUrgent" BOOLEAN NOT NULL DEFAULT false,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TravelRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TravelPassenger" (
    "id" TEXT NOT NULL,
    "travelRequestId" TEXT NOT NULL,
    "srNo" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "department" TEXT NOT NULL DEFAULT '',
    "age" INTEGER,
    "gender" TEXT NOT NULL DEFAULT '',
    "travelClass" TEXT NOT NULL DEFAULT '',
    "mobile" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "TravelPassenger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TravelApproval" (
    "id" TEXT NOT NULL,
    "travelRequestId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorRole" "Role" NOT NULL,
    "action" "TravelAction" NOT NULL,
    "fromStatus" "TravelRequestStatus" NOT NULL,
    "toStatus" "TravelRequestStatus" NOT NULL,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TravelApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TravelBooking" (
    "id" TEXT NOT NULL,
    "travelRequestId" TEXT NOT NULL,
    "bookingDate" TIMESTAMP(3) NOT NULL,
    "pnrNo" TEXT NOT NULL DEFAULT '',
    "amount" DOUBLE PRECISION NOT NULL,
    "ticketSentTo" TEXT NOT NULL DEFAULT '',
    "bookingNo" TEXT NOT NULL DEFAULT '',
    "bookedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TravelBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TravelAttachment" (
    "id" TEXT NOT NULL,
    "travelRequestId" TEXT NOT NULL,
    "attachmentId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TravelAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TravelRequest_requestNo_key" ON "TravelRequest"("requestNo");

-- CreateIndex
CREATE INDEX "TravelRequest_employeeId_idx" ON "TravelRequest"("employeeId");

-- CreateIndex
CREATE INDEX "TravelRequest_coordinatorId_idx" ON "TravelRequest"("coordinatorId");

-- CreateIndex
CREATE INDEX "TravelRequest_status_idx" ON "TravelRequest"("status");

-- CreateIndex
CREATE INDEX "TravelPassenger_travelRequestId_idx" ON "TravelPassenger"("travelRequestId");

-- CreateIndex
CREATE INDEX "TravelApproval_travelRequestId_createdAt_idx" ON "TravelApproval"("travelRequestId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TravelBooking_travelRequestId_key" ON "TravelBooking"("travelRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "TravelAttachment_attachmentId_key" ON "TravelAttachment"("attachmentId");

-- CreateIndex
CREATE INDEX "TravelAttachment_travelRequestId_idx" ON "TravelAttachment"("travelRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "User_employeeCode_key" ON "User"("employeeCode");

-- CreateIndex
CREATE INDEX "User_travelCoordinatorId_idx" ON "User"("travelCoordinatorId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_travelCoordinatorId_fkey" FOREIGN KEY ("travelCoordinatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TravelRequest" ADD CONSTRAINT "TravelRequest_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TravelRequest" ADD CONSTRAINT "TravelRequest_coordinatorId_fkey" FOREIGN KEY ("coordinatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TravelPassenger" ADD CONSTRAINT "TravelPassenger_travelRequestId_fkey" FOREIGN KEY ("travelRequestId") REFERENCES "TravelRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TravelApproval" ADD CONSTRAINT "TravelApproval_travelRequestId_fkey" FOREIGN KEY ("travelRequestId") REFERENCES "TravelRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TravelApproval" ADD CONSTRAINT "TravelApproval_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TravelBooking" ADD CONSTRAINT "TravelBooking_travelRequestId_fkey" FOREIGN KEY ("travelRequestId") REFERENCES "TravelRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TravelBooking" ADD CONSTRAINT "TravelBooking_bookedById_fkey" FOREIGN KEY ("bookedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TravelAttachment" ADD CONSTRAINT "TravelAttachment_travelRequestId_fkey" FOREIGN KEY ("travelRequestId") REFERENCES "TravelRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

