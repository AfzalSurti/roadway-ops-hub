-- Financial Planning: the sale planned for each month (April to March) of a financial year, per project.
CREATE TABLE "ProjectSalesPlan" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "financialYear" INTEGER NOT NULL,
    "amounts" DOUBLE PRECISION[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectSalesPlan_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProjectSalesPlan_projectId_financialYear_key" ON "ProjectSalesPlan"("projectId", "financialYear");

ALTER TABLE "ProjectSalesPlan" ADD CONSTRAINT "ProjectSalesPlan_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
