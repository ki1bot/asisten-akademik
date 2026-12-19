BEGIN;

CREATE TABLE IF NOT EXISTS "AccountPreference" (
    "userId" TEXT PRIMARY KEY REFERENCES "User"(id) ON DELETE CASCADE,
    "emailReminder" BOOLEAN NOT NULL DEFAULT FALSE,
    "theme" TEXT NOT NULL DEFAULT 'light'
        CHECK ("theme" IN ('light', 'dark'))
);

CREATE TABLE IF NOT EXISTS "MailJob" (
    id TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    "dedupKey" TEXT NOT NULL UNIQUE,
    subject TEXT NOT NULL,
    body BYTEA NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL
        DEFAULT (now() AT TIME ZONE 'UTC'),
    attempts INTEGER NOT NULL DEFAULT 0,
    "finishedAt" TIMESTAMP(3)
);

CREATE INDEX IF NOT EXISTS "MailJob_pending_idx"
ON "MailJob" ("nextAttemptAt")
WHERE "finishedAt" IS NULL;

CREATE TABLE IF NOT EXISTS "Folder" (
    id TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    UNIQUE ("userId", name)
);

CREATE TABLE IF NOT EXISTS "Group" (
    id TEXT PRIMARY KEY,
    "ownerId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    "inviteCode" TEXT NOT NULL UNIQUE,
    "createdAt" TIMESTAMP(3) NOT NULL
        DEFAULT (now() AT TIME ZONE 'UTC')
);

CREATE TABLE IF NOT EXISTS "GroupMember" (
    "groupId" TEXT NOT NULL REFERENCES "Group"(id) ON DELETE CASCADE,
    "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('OWNER', 'MEMBER')),
    PRIMARY KEY ("groupId", "userId")
);

CREATE TABLE IF NOT EXISTS "GroupTask" (
    id TEXT PRIMARY KEY,
    "groupId" TEXT NOT NULL REFERENCES "Group"(id) ON DELETE CASCADE,
    "assigneeId" TEXT,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
    status TEXT NOT NULL DEFAULT 'TODO'
        CHECK (status IN ('TODO', 'IN_PROGRESS', 'COMPLETED')),
    deadline TIMESTAMP(3),
    FOREIGN KEY ("groupId", "assigneeId")
        REFERENCES "GroupMember"("groupId", "userId")
        ON DELETE SET NULL ("assigneeId")
);

CREATE TABLE IF NOT EXISTS "Note" (
    id TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    "courseId" TEXT REFERENCES "Course"(id) ON DELETE CASCADE,
    "groupId" TEXT REFERENCES "Group"(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
    body TEXT NOT NULL CHECK (length(body) <= 20000),
    "updatedAt" TIMESTAMP(3) NOT NULL
        DEFAULT (now() AT TIME ZONE 'UTC'),
    CHECK (("courseId" IS NOT NULL) <> ("groupId" IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS "GroupComment" (
    id TEXT PRIMARY KEY,
    "groupId" TEXT NOT NULL REFERENCES "Group"(id) ON DELETE CASCADE,
    "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
    "createdAt" TIMESTAMP(3) NOT NULL
        DEFAULT (now() AT TIME ZONE 'UTC')
);

CREATE TABLE IF NOT EXISTS "ActivityLog" (
    id TEXT PRIMARY KEY,
    "groupId" TEXT NOT NULL REFERENCES "Group"(id) ON DELETE CASCADE,
    "userId" TEXT REFERENCES "User"(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL
        DEFAULT (now() AT TIME ZONE 'UTC')
);

CREATE TABLE IF NOT EXISTS "File" (
    id TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    "groupId" TEXT REFERENCES "Group"(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    content BYTEA NOT NULL
        CHECK (octet_length(content) BETWEEN 1 AND 10485760),
    "createdAt" TIMESTAMP(3) NOT NULL
        DEFAULT (now() AT TIME ZONE 'UTC')
);

CREATE TABLE IF NOT EXISTS "Material" (
    id TEXT PRIMARY KEY REFERENCES "File"(id) ON DELETE CASCADE,
    "courseId" TEXT NOT NULL REFERENCES "Course"(id) ON DELETE CASCADE,
    "folderId" TEXT REFERENCES "Folder"(id) ON DELETE SET NULL,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 160)
);

CREATE TABLE IF NOT EXISTS "AssignmentAttachment" (
    id TEXT PRIMARY KEY REFERENCES "File"(id) ON DELETE CASCADE,
    "assignmentId" TEXT NOT NULL REFERENCES "Assignment"(id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "PersonalBackup" (
    id TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    data JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL
        DEFAULT (now() AT TIME ZONE 'UTC')
);

CREATE TABLE IF NOT EXISTS "PushDevice" (
    id TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    "sessionId" TEXT NOT NULL REFERENCES "Session"(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('WEB', 'EXPO')),
    endpoint TEXT NOT NULL UNIQUE,
    keys JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL
        DEFAULT (now() AT TIME ZONE 'UTC')
);

CREATE TABLE IF NOT EXISTS "PushDelivery" (
    "deviceId" TEXT NOT NULL REFERENCES "PushDevice"(id) ON DELETE CASCADE,
    "notificationId" TEXT NOT NULL REFERENCES "Notification"(id)
        ON DELETE CASCADE,
    attempts INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL
        DEFAULT (now() AT TIME ZONE 'UTC'),
    receipt TEXT,
    "finishedAt" TIMESTAMP(3),
    PRIMARY KEY ("deviceId", "notificationId")
);

CREATE INDEX IF NOT EXISTS "GroupMember_user_idx"
ON "GroupMember" ("userId");

CREATE INDEX IF NOT EXISTS "Note_user_idx"
ON "Note" ("userId");

CREATE INDEX IF NOT EXISTS "File_user_idx"
ON "File" ("userId");

CREATE INDEX IF NOT EXISTS "ActivityLog_group_idx"
ON "ActivityLog" ("groupId", "createdAt");

COMMIT;