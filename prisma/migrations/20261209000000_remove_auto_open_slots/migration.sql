-- Marking someone Left no longer creates a separate "TO BE NAME" row for their position: the Left
-- person's own row now carries the position (unused MM split Construction / DLP, still planned, and
-- Replace adds the next person from it). This removes the placeholder rows that were auto-created
-- that way, so the same leftover MM isn't shown twice.
--
-- Only rows the system itself made are removed: "TO BE NAME", the system remark
-- "Open position — <name> left ...", no MM used yet, and the matching Left person still on record
-- (so the position itself is never lost). TO BE NAME rows imported from the register are untouched.
-- Their planned-days rows go with them (ON DELETE CASCADE).
DELETE FROM "SubStaffAssignment" AS s
WHERE s."status" = 'ACTIVE'
  AND lower(s."staffName") LIKE '%to be name%'
  AND s."remark" LIKE 'Open position — %left%'
  AND s."usedMm" = 0
  AND EXISTS (
    SELECT 1 FROM "SubStaffAssignment" AS l
    WHERE l."status" = 'LEFT'
      AND lower(trim(l."siteName")) = lower(trim(s."siteName"))
      AND lower(trim(l."designation")) = lower(trim(s."designation"))
      AND s."remark" LIKE 'Open position — ' || l."staffName" || ' left%'
  );
