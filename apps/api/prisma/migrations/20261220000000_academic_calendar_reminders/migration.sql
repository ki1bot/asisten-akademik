BEGIN;

CREATE TABLE IF NOT EXISTS "ReminderDelivery" (
    "id" TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL
        REFERENCES "User"("id") ON DELETE CASCADE,
    "createdAt" TIMESTAMP(3) NOT NULL
        DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
);

CREATE INDEX IF NOT EXISTS "ReminderDelivery_userId_idx"
ON "ReminderDelivery"("userId");

CREATE TABLE IF NOT EXISTS "LegacyScheduledNotification" (
    LIKE "Notification" INCLUDING ALL
);

WITH moved AS (
    DELETE FROM "Notification"
    WHERE "scheduledFor" > (
        CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
    )
    AND "type" IN ('ASSIGNMENT', 'EXAM', 'SCHEDULE')
    RETURNING *
)
INSERT INTO "LegacyScheduledNotification"
SELECT * FROM moved
ON CONFLICT ("id") DO NOTHING;

COMMIT;