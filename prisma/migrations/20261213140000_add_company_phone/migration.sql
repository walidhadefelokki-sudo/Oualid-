-- The company's own phone number.
--
-- Nullable with no default: every existing company has none, and a blank
-- string would be indistinguishable from a number nobody has filled in yet.
-- The company profile form asks for it, and the CRM reads it.
ALTER TABLE "Company" ADD COLUMN "phone" TEXT;
