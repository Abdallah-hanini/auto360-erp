-- Rate-limit counters shared by every API instance (serverless runtime, audit finding AUD-004).
-- UNLOGGED: counters are disposable (lost on a crash, never replicated to backups) and cheap to write.
CREATE UNLOGGED TABLE "platform"."rate_limit_window" (
    "key" TEXT NOT NULL,
    "window_start" TIMESTAMPTZ(6) NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "rate_limit_window_pkey" PRIMARY KEY ("key","window_start"),
    CONSTRAINT "rate_limit_window_hits_positive" CHECK ("hits" > 0)
);

CREATE INDEX "rate_limit_window_window_start_idx" ON "platform"."rate_limit_window"("window_start");
