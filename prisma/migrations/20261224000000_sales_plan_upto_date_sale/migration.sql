-- Financial Planning: the sale up to the start of the year as typed in; NULL = worked out from the bills.
ALTER TABLE "ProjectSalesPlan" ADD COLUMN "uptoDateSale" DOUBLE PRECISION;
