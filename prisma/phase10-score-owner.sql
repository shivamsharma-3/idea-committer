-- Additive upgrade for an existing Phase 9 schema. Apply once in a transaction.
-- Never infer ownership of existing anonymous scores from browser session IDs.
BEGIN;
ALTER TABLE "L1Score" ADD COLUMN "userId" TEXT;
ALTER TABLE "L1Score" ADD CONSTRAINT "L1Score_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "L1Score_userId_createdAt_idx" ON "L1Score"("userId", "createdAt");
COMMIT;
