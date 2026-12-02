-- Repairs "TO BE NAME" open slots auto-created when someone was marked Left (remark
-- "Open position — <name> left ..."). They were created with the leaver's leaving date as Start Date
-- and only a Total MM, so the plan treated the project as just starting and found no Construction /
-- DLP balance (0 days). Start Date is the project's commencement, so they now take the project's dates
-- from the person who left, and the inherited balance is split by side the same way the app does
-- (Used MM drawn from Construction + its EOT first, then DLP + its EOT). Only slots with no split yet.
WITH src AS (
  SELECT
    s."id" AS slot_id,
    l."startDate", l."lastBilledDate", l."lastBilledMonth", l."usedMm",
    l."mmConstruction" + CASE
      WHEN l."mmEotConstruction" + l."mmEotDlp" > 0 THEN l."mmEotConstruction"
      WHEN l."eotAppliesTo" = 'CONSTRUCTION' THEN l."mmEot" ELSE 0 END AS cons_total,
    l."mmDlp" + CASE
      WHEN l."mmEotConstruction" + l."mmEotDlp" > 0 THEN l."mmEotDlp"
      WHEN l."eotAppliesTo" = 'DLP' THEN l."mmEot" ELSE 0 END AS dlp_total,
    ROW_NUMBER() OVER (PARTITION BY s."id" ORDER BY l."updatedAt" DESC) AS rn
  FROM "SubStaffAssignment" s
  JOIN "SubStaffAssignment" l
    ON l."status" = 'LEFT'
   AND lower(trim(l."siteName")) = lower(trim(s."siteName"))
   AND lower(trim(l."designation")) = lower(trim(s."designation"))
   AND s."remark" LIKE 'Open position — ' || l."staffName" || ' left%'
  WHERE s."status" = 'ACTIVE'
    AND lower(s."staffName") LIKE '%to be name%'
    AND s."remark" LIKE 'Open position — %'
    AND s."mmConstruction" = 0 AND s."mmDlp" = 0
)
UPDATE "SubStaffAssignment" AS s
SET "startDate" = src."startDate",
    "lastBilledDate" = COALESCE(src."lastBilledDate", s."lastBilledDate"),
    "lastBilledMonth" = COALESCE(src."lastBilledMonth", s."lastBilledMonth"),
    "mmConstruction" = CASE WHEN src.cons_total + src.dlp_total > 0 THEN GREATEST(0, src.cons_total - src."usedMm") ELSE 0 END,
    "mmDlp" = CASE WHEN src.cons_total + src.dlp_total > 0
                   THEN GREATEST(0, src.dlp_total - GREATEST(0, src."usedMm" - src.cons_total)) ELSE 0 END,
    "endDate" = COALESCE((
      SELECT mode() WITHIN GROUP (ORDER BY a."endDate")
      FROM "SubStaffAssignment" a
      WHERE a."status" = 'ACTIVE' AND a."endDate" IS NOT NULL AND a."id" <> s."id"
        AND lower(trim(a."siteName")) = lower(trim(s."siteName"))
    ), s."endDate"),
    "mmEot" = 0, "mmEotConstruction" = 0, "mmEotDlp" = 0,
    "totalMm" = CASE WHEN src.cons_total + src.dlp_total > 0
                     THEN GREATEST(0, src.cons_total - src."usedMm") + GREATEST(0, src.dlp_total - GREATEST(0, src."usedMm" - src.cons_total))
                     ELSE s."totalMm" END,
    "updatedAt" = CURRENT_TIMESTAMP
FROM src
WHERE s."id" = src.slot_id AND src.rn = 1;
