-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'DATA_SHARING';

-- CreateTable
CREATE TABLE "DataShareProject" (
    "id" TEXT NOT NULL,
    "projectId" TEXT,
    "projectNumber" TEXT NOT NULL,
    "projectName" TEXT NOT NULL,
    "clientName" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DataShareProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataShare" (
    "id" TEXT NOT NULL,
    "dataShareProjectId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "maxOpens" INTEGER,
    "openCount" INTEGER NOT NULL DEFAULT 0,
    "disabledAt" TIMESTAMP(3),
    "filesDeletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DataShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataShareFile" (
    "id" TEXT NOT NULL,
    "shareId" TEXT NOT NULL,
    "srNo" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "received" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DataShareFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataShareOpen" (
    "id" TEXT NOT NULL,
    "shareId" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT NOT NULL DEFAULT '',
    "device" TEXT NOT NULL DEFAULT '',
    "downloads" TEXT[],

    CONSTRAINT "DataShareOpen_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DataShareProject_createdById_idx" ON "DataShareProject"("createdById");

-- CreateIndex
CREATE INDEX "DataShareProject_projectId_idx" ON "DataShareProject"("projectId");

-- CreateIndex
CREATE INDEX "DataShare_dataShareProjectId_idx" ON "DataShare"("dataShareProjectId");

-- CreateIndex
CREATE INDEX "DataShare_createdById_idx" ON "DataShare"("createdById");

-- CreateIndex
CREATE INDEX "DataShareFile_shareId_idx" ON "DataShareFile"("shareId");

-- CreateIndex
CREATE INDEX "DataShareOpen_shareId_idx" ON "DataShareOpen"("shareId");

-- AddForeignKey
ALTER TABLE "DataShareProject" ADD CONSTRAINT "DataShareProject_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataShareProject" ADD CONSTRAINT "DataShareProject_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataShare" ADD CONSTRAINT "DataShare_dataShareProjectId_fkey" FOREIGN KEY ("dataShareProjectId") REFERENCES "DataShareProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataShare" ADD CONSTRAINT "DataShare_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataShareFile" ADD CONSTRAINT "DataShareFile_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "DataShare"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataShareOpen" ADD CONSTRAINT "DataShareOpen_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "DataShare"("id") ON DELETE CASCADE ON UPDATE CASCADE;

