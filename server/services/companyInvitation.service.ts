import crypto from "crypto";
import bcrypt from "bcryptjs";
import { CompanyMemberRole } from "@prisma/client";
import prisma from "../utils/prisma";

/**
 * Inviting a colleague onto a company account.
 *
 * The team panel used to write invitations into Firestore, show the owner a
 * mock-up of the email that would have been sent, and let them click "Donner
 * accès" — which recorded nothing. Nobody ever got access, and the only sign
 * of that was the member list staying at one person.
 *
 * This is the real path: an owner names an address, that address receives a
 * link, whoever opens it sets a password, and a CompanyMember row is written.
 * From then on they are a recruiter on that company, with the company's plan
 * and the company's offers — the same account, not a copy of it.
 *
 * As with email confirmation, only the SHA-256 of the token is stored. The
 * value in the link is never written down, so a leaked database does not hand
 * anybody a company account.
 */

const TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Not a password hash: the input is already 256 bits, so a slow KDF buys
 *  nothing and costs a round of CPU on every click. */
const digest = (raw: string) => crypto.createHash("sha256").update(raw).digest("hex");

/** Mail addresses are not case-sensitive; the stored form is lower-cased so a
 *  link mailed to Nadia@ still matches an account created as nadia@. */
export const normaliseEmail = (value: unknown): string =>
  String(value ?? "").trim().toLowerCase();

/** Roles an owner may hand out. OWNER is not among them: a company has exactly
 *  one, created with it, and transferring it is a different operation. */
export const INVITABLE_ROLES: CompanyMemberRole[] = ["ADMIN", "HR_MANAGER", "RECRUITER"];

export const isInvitableRole = (value: unknown): value is CompanyMemberRole =>
  typeof value === "string" && (INVITABLE_ROLES as string[]).includes(value);

/**
 * The address the link in an invitation email points at.
 *
 * The recruitment app has no router — a view is a string in `App.tsx` — so the
 * token rides on the site root as a query parameter, the same way email
 * confirmation does. The app reads it on load and strips it from the bar.
 */
export const invitationUrl = (token: string) => {
  const base = (process.env.APP_URL || "https://www.darlemploi.dz").replace(/\/$/, "");
  return `${base}/?equipe=${encodeURIComponent(token)}`;
};

export type IssueResult =
  | { ok: true; token: string; invitationId: string }
  | { ok: false; reason: "already-member" | "already-elsewhere" };

/**
 * Creates an invitation and returns the token to mail out.
 *
 * Any earlier live invitation to the same address on the same company is
 * revoked first. Replacing rather than accumulating means re-sending cannot
 * build a pile of working links to one company, and the newest email is always
 * the one that works — which is what someone who clicked "resend" expects.
 */
export const issueCompanyInvitation = async (params: {
  companyId: string;
  email: string;
  role: CompanyMemberRole;
  invitedById: string;
}): Promise<IssueResult> => {
  const email = normaliseEmail(params.email);

  /* Already on a company account?
   *
   * A RecruiterProfile reaches its company through CompanyMember, and the
   * recruitment side assumes one company per recruiter throughout — the plan
   * lookup, the posting quota and the scope helper all resolve the oldest
   * membership. Inviting someone who already belongs somewhere would create a
   * second one and quietly change which company those answer for, so it is
   * refused with a distinct reason rather than a generic failure.
   */
  const existing = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      recruiterProfile: {
        select: { id: true, companies: { select: { companyId: true } } },
      },
    },
  });

  const memberships = existing?.recruiterProfile?.companies ?? [];
  if (memberships.some((m) => m.companyId === params.companyId)) {
    return { ok: false, reason: "already-member" };
  }
  if (memberships.length) {
    return { ok: false, reason: "already-elsewhere" };
  }

  const raw = crypto.randomBytes(32).toString("base64url");

  const [, invitation] = await prisma.$transaction([
    prisma.companyInvitation.updateMany({
      where: {
        companyId: params.companyId,
        email,
        acceptedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    }),
    prisma.companyInvitation.create({
      data: {
        companyId: params.companyId,
        email,
        role: params.role,
        tokenHash: digest(raw),
        invitedById: params.invitedById,
        expiresAt: new Date(Date.now() + TTL_MS),
      },
      select: { id: true },
    }),
  ]);

  return { ok: true, token: raw, invitationId: invitation.id };
};

export interface InvitationPreview {
  email: string;
  role: CompanyMemberRole;
  companyName: string;
  companyLogoUrl: string | null;
  invitedByName: string | null;
  expiresAt: Date;
  /** True when the address already has an account, so the form asks them to
   *  sign in instead of choosing a password. */
  hasAccount: boolean;
}

export type LookupResult =
  | { ok: true; preview: InvitationPreview }
  | { ok: false; reason: "invalid" | "expired" | "revoked" | "accepted" };

/**
 * What the invitation page shows before anybody commits to anything.
 *
 * Reveals the company, the role and the address it was sent to — enough for
 * the recipient to recognise it — and nothing about the company's data.
 */
export const lookupCompanyInvitation = async (raw: string): Promise<LookupResult> => {
  if (!raw || typeof raw !== "string") return { ok: false, reason: "invalid" };

  const invitation = await prisma.companyInvitation.findUnique({
    where: { tokenHash: digest(raw) },
    select: {
      email: true,
      role: true,
      expiresAt: true,
      acceptedAt: true,
      revokedAt: true,
      company: { select: { name: true, logo: { select: { url: true } } } },
      invitedBy: { select: { firstName: true, lastName: true } },
    },
  });

  if (!invitation) return { ok: false, reason: "invalid" };
  if (invitation.revokedAt) return { ok: false, reason: "revoked" };
  if (invitation.acceptedAt) return { ok: false, reason: "accepted" };
  if (invitation.expiresAt.getTime() < Date.now()) return { ok: false, reason: "expired" };

  const inviter = [invitation.invitedBy?.firstName, invitation.invitedBy?.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  const account = await prisma.user.findUnique({
    where: { email: invitation.email },
    select: { id: true },
  });

  return {
    ok: true,
    preview: {
      email: invitation.email,
      role: invitation.role,
      companyName: invitation.company.name,
      companyLogoUrl: invitation.company.logo?.url ?? null,
      invitedByName: inviter || null,
      expiresAt: invitation.expiresAt,
      hasAccount: !!account,
    },
  };
};

export type AcceptResult =
  | { ok: true; userId: string; companyName: string }
  | {
      ok: false;
      reason:
        | "invalid"
        | "expired"
        | "revoked"
        | "accepted"
        | "already-member"
        | "already-elsewhere"
        | "not-a-recruiter";
    };

/**
 * Spends an invitation: creates or links the account and writes the membership.
 *
 * One transaction, so a half-joined colleague cannot exist — an account with
 * no membership would be a recruiter with no company, which every plan and
 * quota lookup on the platform reads as FREE with nothing in it.
 *
 * `password` is only used when the address has no account yet. Someone who
 * already has one signs in with the password they have; this never overwrites
 * it, because a link in a mailbox must not be a way to change a password.
 */
export const acceptCompanyInvitation = async (params: {
  token: string;
  firstName?: string | null;
  lastName?: string | null;
  password?: string | null;
}): Promise<AcceptResult> => {
  if (!params.token || typeof params.token !== "string") {
    return { ok: false, reason: "invalid" };
  }

  const invitation = await prisma.companyInvitation.findUnique({
    where: { tokenHash: digest(params.token) },
    select: {
      id: true,
      companyId: true,
      email: true,
      role: true,
      expiresAt: true,
      acceptedAt: true,
      revokedAt: true,
      company: { select: { name: true } },
    },
  });

  if (!invitation) return { ok: false, reason: "invalid" };
  if (invitation.revokedAt) return { ok: false, reason: "revoked" };
  if (invitation.acceptedAt) return { ok: false, reason: "accepted" };
  if (invitation.expiresAt.getTime() < Date.now()) return { ok: false, reason: "expired" };

  const existing = await prisma.user.findUnique({
    where: { email: invitation.email },
    select: {
      id: true,
      role: true,
      recruiterProfile: {
        select: { id: true, companies: { select: { companyId: true } } },
      },
    },
  });

  // A candidate account cannot become a recruiter by accepting an invitation:
  // the two sides of the platform read `role` to decide which dashboard to
  // render, and flipping it would strip the person of their applications.
  if (existing && existing.role !== "RECRUITER") {
    return { ok: false, reason: "not-a-recruiter" };
  }

  const memberships = existing?.recruiterProfile?.companies ?? [];
  if (memberships.some((m) => m.companyId === invitation.companyId)) {
    // Already in. Spend the invitation so the link stops working, and report
    // success: a second click is the common case, and telling someone who is
    // a member that the link is invalid would be a lie.
    await prisma.companyInvitation.update({
      where: { id: invitation.id },
      data: { acceptedAt: new Date() },
      select: { id: true },
    });
    return { ok: true, userId: existing!.id, companyName: invitation.company.name };
  }
  if (memberships.length) return { ok: false, reason: "already-elsewhere" };

  const userId = await prisma.$transaction(async (tx) => {
    let id = existing?.id ?? null;
    let recruiterProfileId = existing?.recruiterProfile?.id ?? null;

    if (!id) {
      const created = await tx.user.create({
        data: {
          email: invitation.email,
          password: await bcrypt.hash(params.password!, 12),
          role: "RECRUITER",
          firstName: params.firstName?.trim() || null,
          lastName: params.lastName?.trim() || null,
          /* The link in the mailbox is the proof. Clicking it shows the
           * person reads that address, which is exactly what email
           * confirmation asks for — so this account starts ACTIVE and
           * confirmed rather than nagging them to confirm an address they
           * just demonstrated they can read. */
          emailVerified: true,
          status: "ACTIVE",
          recruiterProfile: { create: {} },
        },
        select: { id: true, recruiterProfile: { select: { id: true } } },
      });
      id = created.id;
      recruiterProfileId = created.recruiterProfile!.id;
    } else if (!recruiterProfileId) {
      // A recruiter account with no profile row — possible for accounts made
      // before the profile was created alongside the user.
      const profile = await tx.recruiterProfile.create({
        data: { userId: id },
        select: { id: true },
      });
      recruiterProfileId = profile.id;
    }

    await tx.companyMember.create({
      data: {
        companyId: invitation.companyId,
        recruiterId: recruiterProfileId!,
        role: invitation.role,
      },
      select: { id: true },
    });

    await tx.companyInvitation.update({
      where: { id: invitation.id },
      data: { acceptedAt: new Date() },
      select: { id: true },
    });

    return id!;
  });

  return { ok: true, userId, companyName: invitation.company.name };
};
