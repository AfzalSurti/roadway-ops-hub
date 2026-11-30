-- Saved AI results for Staff Planning (clash solutions, open-position recommendations), so the same
-- answer is reused until the user explicitly regenerates it instead of paying for a new AI call on
-- every click.
CREATE TABLE "SubStaffAiCache" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "cacheKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL DEFAULT '',
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubStaffAiCache_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SubStaffAiCache_kind_cacheKey_key" ON "SubStaffAiCache"("kind", "cacheKey");
