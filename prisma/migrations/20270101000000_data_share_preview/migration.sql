-- AlterTable
ALTER TABLE "DataShareFile" ADD COLUMN     "allowDownload" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "DataShareOpen" ADD COLUMN     "previews" TEXT[];

