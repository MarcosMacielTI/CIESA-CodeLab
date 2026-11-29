CREATE TABLE "AdminBootstrapState" (
    "id" BOOLEAN NOT NULL DEFAULT TRUE,
    "consumedAt" TIMESTAMPTZ(3),

    CONSTRAINT "AdminBootstrapState_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AdminBootstrapState_singleton_check" CHECK ("id" = TRUE)
);

INSERT INTO "AdminBootstrapState" ("id", "consumedAt")
SELECT
    TRUE,
    CASE
        WHEN EXISTS (SELECT 1 FROM "User" WHERE "role" = 'ADMIN')
            THEN CURRENT_TIMESTAMP
        ELSE NULL
    END;
