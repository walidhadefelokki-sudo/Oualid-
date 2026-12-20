-- The job description, with its structure kept.
--
-- Nullable with no backfill: every offer written before today is plain text
-- in "description" and must keep rendering exactly as it did. A null here
-- means "this one was never formatted", which is the truth.
ALTER TABLE "Job" ADD COLUMN "descriptionRich" JSONB;

-- A decision that is not the end of the process.
--
-- Added rather than reusing HIRED: the acceptance e-mail tells the candidate
-- the employer wants to carry on with them, which is not a hire. Appended at
-- the end of the enum because Postgres can only add a value at a position
-- relative to an existing one, and order carries no meaning here.
ALTER TYPE "ApplicationStatus" ADD VALUE IF NOT EXISTS 'ACCEPTED';

-- How the accept/reject e-mail to the candidate ended up.
DO $$
BEGIN
  CREATE TYPE "DecisionEmailStatus" AS ENUM ('SENT', 'FAILED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

-- The decision, and whether the candidate was told.
--
-- "decisionEmailFor" is what prevents a duplicate: a send happens only when
-- the decision being recorded is not the one already written about, so a
-- recruiter clicking Refuser twice sends one e-mail. The status and the
-- error are for support — a failed send leaves the decision standing, so
-- without them nobody would know the candidate never heard.
ALTER TABLE "Application" ADD COLUMN "rejectionReason" TEXT;
ALTER TABLE "Application" ADD COLUMN "decisionEmailFor" "ApplicationStatus";
ALTER TABLE "Application" ADD COLUMN "decisionEmailStatus" "DecisionEmailStatus";
ALTER TABLE "Application" ADD COLUMN "decisionEmailAt" TIMESTAMP(3);
ALTER TABLE "Application" ADD COLUMN "decisionEmailError" TEXT;
