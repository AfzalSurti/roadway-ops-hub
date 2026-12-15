-- Hand-set attendance dates as a list of days (e.g. 1, 10, 15, 20) instead of only one from-to range.
ALTER TABLE "SubStaffInputPlan" ADD COLUMN "scheduleDays" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
