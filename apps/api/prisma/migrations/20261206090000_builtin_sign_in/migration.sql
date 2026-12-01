-- Built-in sign-in for the cloud deployment (AUTH_MODE=builtin). New tables only; nothing existing changes.
-- Passwords are scrypt hashes, authenticator secrets AES-256-GCM encrypted, refresh tokens stored as hashes.
-- CreateTable
CREATE TABLE "iam"."credential" (
    "subject" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'en',
    "password_hash" TEXT,
    "password_history" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "totp_required" BOOLEAN NOT NULL DEFAULT false,
    "totp_secret_enc" TEXT,
    "totp_pending_enc" TEXT,
    "totp_last_step" BIGINT,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credential_pkey" PRIMARY KEY ("subject")
);

-- CreateTable
CREATE TABLE "iam"."auth_session" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "subject" TEXT NOT NULL,
    "family_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "rotated_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "auth_session_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "credential_username_key" ON "iam"."credential"("username");

-- CreateIndex
CREATE UNIQUE INDEX "auth_session_token_hash_key" ON "iam"."auth_session"("token_hash");

-- CreateIndex
CREATE INDEX "auth_session_subject_idx" ON "iam"."auth_session"("subject");

-- AddForeignKey
ALTER TABLE "iam"."auth_session" ADD CONSTRAINT "auth_session_subject_fkey" FOREIGN KEY ("subject") REFERENCES "iam"."credential"("subject") ON DELETE CASCADE ON UPDATE CASCADE;


-- Reviewed constraints.
ALTER TABLE "iam"."credential"
  ADD CONSTRAINT "credential_username_lower" CHECK ("username" = lower("username") AND length("username") BETWEEN 3 AND 50),
  ADD CONSTRAINT "credential_failed_attempts_nonneg" CHECK ("failed_attempts" >= 0),
  ADD CONSTRAINT "credential_locale_check" CHECK ("locale" IN ('en', 'ar'));
ALTER TABLE "iam"."auth_session"
  ADD CONSTRAINT "auth_session_expiry_after_creation" CHECK ("expires_at" > "created_at");
