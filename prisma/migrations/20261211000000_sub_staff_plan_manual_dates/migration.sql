-- Attendance dates set by hand for a month (day of month, inclusive); null = laid out automatically.
ALTER TABLE "SubStaffInputPlan" ADD COLUMN "scheduleFromDay" INTEGER,
ADD COLUMN "scheduleToDay" INTEGER;
