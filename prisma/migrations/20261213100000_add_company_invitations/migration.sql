-- Invitations for a colleague to join a company account.
--
-- Only the SHA-256 of the link's token is stored, so a copy of this table does
-- not let anyone accept an invitation. The row survives acceptance: acceptedAt
-- and revokedAt are what spend it, and the owner keeps a record of who was
-- invited and by whom.

CREATE TABLE "CompanyInvitation" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "CompanyMemberRole" NOT NULL DEFAULT 'RECRUITER',
    "tokenHash" TEXT NOT NULL,
    "invitedById" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompanyInvitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CompanyInvitation_tokenHash_key" ON "CompanyInvitation"("tokenHash");
CREATE INDEX "CompanyInvitation_companyId_idx" ON "CompanyInvitation"("companyId");
CREATE INDEX "CompanyInvitation_email_idx" ON "CompanyInvitation"("email");

ALTER TABLE "CompanyInvitation"
    ADD CONSTRAINT "CompanyInvitation_companyId_fkey"
    FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CompanyInvitation"
    ADD CONSTRAINT "CompanyInvitation_invitedById_fkey"
    FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
