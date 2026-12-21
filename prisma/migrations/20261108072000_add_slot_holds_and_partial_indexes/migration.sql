-- CreateTable
CREATE TABLE IF NOT EXISTS "slot_holds" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" TEXT NOT NULL,
    "time_slot_id" TEXT NOT NULL,
    "transaction_uuid" TEXT NOT NULL,
    "expires_at" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "slot_holds_time_slot_id_fkey" FOREIGN KEY ("time_slot_id") REFERENCES "time_slots" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "slot_holds_transaction_uuid_key" ON "slot_holds"("transaction_uuid");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "slot_holds_date_time_slot_id_status_idx" ON "slot_holds"("date", "time_slot_id", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "slot_holds_expires_at_idx" ON "slot_holds"("expires_at");

-- Double booking prevention partial unique indexes (SQLite native)
CREATE UNIQUE INDEX IF NOT EXISTS "idx_unique_confirmed_booking_slot" 
ON "bookings"("date", "time_slot_id") 
WHERE "status" IN ('confirmed', 'completed') AND "time_slot_id" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "idx_unique_active_slot_hold" 
ON "slot_holds"("date", "time_slot_id") 
WHERE "status" = 'active';

