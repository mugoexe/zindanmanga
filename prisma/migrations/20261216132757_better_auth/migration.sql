-- Auth.js tabloları Better Auth düzenine geçer. Var olan kullanıcıların adı,
-- görseli, doğrulama durumu ve şifre özeti korunur.

-- Bu iki tablo giriş ekranları gelmeden önce hiç kullanılmadı.
DROP TABLE "Session";
DROP TABLE "Account";
DROP TABLE "VerificationToken";

CREATE TABLE "Account" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "providerId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "password" TEXT,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMPTZ(3),
    "refreshTokenExpiresAt" TIMESTAMPTZ(3),
    "scope" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Verification" (
    "id" UUID NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Verification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Account_providerId_accountId_key" ON "Account"("providerId", "accountId");
CREATE INDEX "Account_userId_idx" ON "Account"("userId");
CREATE UNIQUE INDEX "Session_token_key" ON "Session"("token");
CREATE INDEX "Session_userId_idx" ON "Session"("userId");
CREATE INDEX "Verification_identifier_idx" ON "Verification"("identifier");

ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ad ve görsel Profile'dan User'a taşınır.
ALTER TABLE "User" ADD COLUMN "name" VARCHAR(50), ADD COLUMN "image" TEXT;
UPDATE "User" u SET "name" = p."displayName", "image" = p."avatarUrl"
FROM "Profile" p WHERE p."userId" = u."id";
UPDATE "User" SET "name" = COALESCE("username"::text, 'Okur') WHERE "name" IS NULL;
ALTER TABLE "User" ALTER COLUMN "name" SET NOT NULL;
ALTER TABLE "Profile" DROP COLUMN "displayName", DROP COLUMN "avatarUrl";

-- Doğrulama zamanı yerine yalnızca doğrulanıp doğrulanmadığı tutulur.
ALTER TABLE "User"
    ALTER COLUMN "emailVerified" TYPE BOOLEAN USING ("emailVerified" IS NOT NULL),
    ALTER COLUMN "emailVerified" SET DEFAULT false,
    ALTER COLUMN "emailVerified" SET NOT NULL;

-- Şifre özeti hesap tablosuna taşınır.
INSERT INTO "Account" ("id", "userId", "providerId", "accountId", "password", "updatedAt")
SELECT gen_random_uuid(), "id", 'credential', "id"::text, "passwordHash", CURRENT_TIMESTAMP
FROM "User" WHERE "passwordHash" IS NOT NULL;
ALTER TABLE "User" DROP COLUMN "passwordHash";
