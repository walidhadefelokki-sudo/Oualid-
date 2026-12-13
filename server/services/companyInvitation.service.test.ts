import { afterAll, beforeEach, describe, expect, it } from "vitest";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

/**
 * Team invitations, against a real database.
 *
 * What matters here is not that an invitation can be sent — it is everything
 * that must not happen: a link working twice, a revoked or expired link still
 * letting somebody in, a link in a mailbox being a way to reset an existing
 * password, and a half-written join leaving a recruiter with no company.
 * Those are all decided by rows and a transaction, so the database is part of
 * the test.
 */

const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

const isLocal = !!url && /@(localhost|127\.0\.0\.1)[:/]/.test(url);
if (!url) throw new Error("TEST_DATABASE_URL or DATABASE_URL must be set");
if (!isLocal && !process.env.ALLOW_REMOTE_TEST_DB) {
  throw new Error(
    "Refusing to run tests against a non-local database. These tests write and " +
      "delete rows. Set TEST_DATABASE_URL to a local database, or set " +
      "ALLOW_REMOTE_TEST_DB=1 if you are certain."
  );
}

process.env.DATABASE_URL = url;

const prisma = new PrismaClient({ datasources: { db: { url } } });

const invitations = await import("./companyInvitation.service");
const scope = await import("../utils/companyScope");

const TAG = "invite-test";
const OWNER_EMAIL = `${TAG}-owner@example.invalid`;
const GUEST_EMAIL = `${TAG}-guest@example.invalid`;
const OTHER_EMAIL = `${TAG}-other@example.invalid`;

const digest = (raw: string) => crypto.createHash("sha256").update(raw).digest("hex");

let ownerUserId: string;
let companyId: string;

const wipe = async () => {
  await prisma.company.deleteMany({ where: { slug: { startsWith: TAG } } });
  await prisma.user.deleteMany({ where: { email: { contains: TAG } } });
};

/** One company with one owner, which is how every account starts. */
const reset = async () => {
  await wipe();

  const owner = await prisma.user.create({
    data: {
      email: OWNER_EMAIL,
      password: "x",
      role: "RECRUITER",
      firstName: "Karim",
      lastName: "Belkacem",
      recruiterProfile: { create: {} },
    },
    select: { id: true, recruiterProfile: { select: { id: true } } },
  });

  const company = await prisma.company.create({
    data: {
      name: "Numidia Télécom",
      slug: `${TAG}-numidia`,
      plan: "CORPORATE",
      members: {
        create: { role: "OWNER", recruiter: { connect: { id: owner.recruiterProfile!.id } } },
      },
    },
    select: { id: true },
  });

  ownerUserId = owner.id;
  companyId = company.id;
};

const invite = (email = GUEST_EMAIL) =>
  invitations.issueCompanyInvitation({
    companyId,
    email,
    role: "RECRUITER",
    invitedById: ownerUserId,
  });

beforeEach(reset);

afterAll(async () => {
  await wipe();
  await prisma.$disconnect();
});

describe("issueCompanyInvitation", () => {
  it("stores only the hash, never the value in the link", async () => {
    const issued = await invite();
    if (issued.ok === false) throw new Error("expected an invitation");

    const row = await prisma.companyInvitation.findUniqueOrThrow({
      where: { id: issued.invitationId },
      select: { tokenHash: true, email: true },
    });

    expect(row.tokenHash).toBe(digest(issued.token));
    expect(row.tokenHash).not.toBe(issued.token);
  });

  it("lower-cases the address, so the link matches whatever case they sign up with", async () => {
    const issued = await invite("Guest.MIXED@Example.Invalid");
    if (issued.ok === false) throw new Error("expected an invitation");

    const row = await prisma.companyInvitation.findUniqueOrThrow({
      where: { id: issued.invitationId },
      select: { email: true },
    });

    expect(row.email).toBe("guest.mixed@example.invalid");
  });

  it("revokes the previous link when one is re-sent", async () => {
    const first = await invite();
    if (first.ok === false) throw new Error("expected an invitation");
    const second = await invite();
    if (second.ok === false) throw new Error("expected an invitation");

    expect(await invitations.lookupCompanyInvitation(first.token)).toMatchObject({
      ok: false,
      reason: "revoked",
    });
    expect(await invitations.lookupCompanyInvitation(second.token)).toMatchObject({
      ok: true,
    });
  });

  it("refuses somebody already on this company", async () => {
    expect(await invite(OWNER_EMAIL)).toEqual({ ok: false, reason: "already-member" });
  });

  it("refuses somebody who belongs to another company", async () => {
    const other = await prisma.user.create({
      data: {
        email: OTHER_EMAIL,
        password: "x",
        role: "RECRUITER",
        recruiterProfile: { create: {} },
      },
      select: { recruiterProfile: { select: { id: true } } },
    });
    await prisma.company.create({
      data: {
        name: "Autre",
        slug: `${TAG}-autre`,
        members: {
          create: { role: "OWNER", recruiter: { connect: { id: other.recruiterProfile!.id } } },
        },
      },
    });

    expect(await invite(OTHER_EMAIL)).toEqual({ ok: false, reason: "already-elsewhere" });
  });
});

describe("lookupCompanyInvitation", () => {
  it("names the company and the inviter, and nothing else about them", async () => {
    const issued = await invite();
    if (issued.ok === false) throw new Error("expected an invitation");

    const result = await invitations.lookupCompanyInvitation(issued.token);
    if (result.ok === false) throw new Error("expected a preview");

    expect(result.preview.companyName).toBe("Numidia Télécom");
    expect(result.preview.invitedByName).toBe("Karim Belkacem");
    expect(result.preview.email).toBe(GUEST_EMAIL);
    expect(result.preview.hasAccount).toBe(false);
  });

  it("refuses a token that was never issued", async () => {
    expect(await invitations.lookupCompanyInvitation("not-a-token")).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("refuses an expired link", async () => {
    const issued = await invite();
    if (issued.ok === false) throw new Error("expected an invitation");

    await prisma.companyInvitation.update({
      where: { id: issued.invitationId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expect(await invitations.lookupCompanyInvitation(issued.token)).toEqual({
      ok: false,
      reason: "expired",
    });
  });
});

describe("acceptCompanyInvitation", () => {
  it("creates the account, joins the company, and spends the link", async () => {
    const issued = await invite();
    if (issued.ok === false) throw new Error("expected an invitation");

    const accepted = await invitations.acceptCompanyInvitation({
      token: issued.token,
      firstName: "Nadia",
      lastName: "Rahmani",
      password: "un-mot-de-passe-long",
    });
    if (accepted.ok === false) throw new Error("expected to join");

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: GUEST_EMAIL },
      select: {
        role: true,
        status: true,
        emailVerified: true,
        password: true,
        recruiterProfile: { select: { companies: { select: { companyId: true, role: true } } } },
      },
    });

    expect(user.role).toBe("RECRUITER");
    // Clicking the link proves they read the mailbox, which is exactly what
    // email confirmation asks for — so the account is not born nagging.
    expect(user.status).toBe("ACTIVE");
    expect(user.emailVerified).toBe(true);
    expect(await bcrypt.compare("un-mot-de-passe-long", user.password!)).toBe(true);
    expect(user.recruiterProfile!.companies).toEqual([
      { companyId, role: "RECRUITER" },
    ]);

    // Spent: the same link must not work again.
    expect(
      await invitations.acceptCompanyInvitation({
        token: issued.token,
        firstName: "Nadia",
        password: "un-mot-de-passe-long",
      })
    ).toMatchObject({ ok: false, reason: "accepted" });
  });

  it("does not overwrite the password of an address that already has an account", async () => {
    const existing = await prisma.user.create({
      data: {
        email: GUEST_EMAIL,
        password: await bcrypt.hash("son-mot-de-passe-actuel", 12),
        role: "RECRUITER",
        recruiterProfile: { create: {} },
      },
      select: { id: true },
    });

    const issued = await invite();
    if (issued.ok === false) throw new Error("expected an invitation");

    const accepted = await invitations.acceptCompanyInvitation({
      token: issued.token,
      password: "un-mot-de-passe-choisi-par-un-inconnu",
    });
    if (accepted.ok === false) throw new Error("expected to join");

    const after = await prisma.user.findUniqueOrThrow({
      where: { id: existing.id },
      select: { password: true },
    });

    expect(await bcrypt.compare("son-mot-de-passe-actuel", after.password!)).toBe(true);
    expect(
      await bcrypt.compare("un-mot-de-passe-choisi-par-un-inconnu", after.password!)
    ).toBe(false);
  });

  it("refuses a candidate account, which would lose them their applications", async () => {
    await prisma.user.create({
      data: {
        email: GUEST_EMAIL,
        password: "x",
        role: "CANDIDATE",
        candidateProfile: { create: {} },
      },
    });

    const issued = await invite();
    if (issued.ok === false) throw new Error("expected an invitation");

    expect(
      await invitations.acceptCompanyInvitation({
        token: issued.token,
        password: "un-mot-de-passe-long",
      })
    ).toEqual({ ok: false, reason: "not-a-recruiter" });
  });

  it("refuses a revoked link", async () => {
    const issued = await invite();
    if (issued.ok === false) throw new Error("expected an invitation");

    await prisma.companyInvitation.update({
      where: { id: issued.invitationId },
      data: { revokedAt: new Date() },
    });

    expect(
      await invitations.acceptCompanyInvitation({
        token: issued.token,
        firstName: "Nadia",
        password: "un-mot-de-passe-long",
      })
    ).toEqual({ ok: false, reason: "revoked" });

    expect(await prisma.user.findUnique({ where: { email: GUEST_EMAIL } })).toBeNull();
  });
});

/**
 * The other half of joining: once in, the colleague must see the same data.
 *
 * Every recruitment row carries the recruiter id of whoever created it, so a
 * colleague with their own RecruiterProfile would land on an empty dashboard
 * unless reads resolve the whole company. This is the rule those reads use.
 */
describe("company scope after joining", () => {
  /** Joins GUEST_EMAIL to the company and returns both sides' ids. */
  const joinGuest = async () => {
    const issued = await invite();
    if (issued.ok === false) throw new Error("expected an invitation");

    const accepted = await invitations.acceptCompanyInvitation({
      token: issued.token,
      firstName: "Nadia",
      password: "un-mot-de-passe-long",
    });
    if (accepted.ok === false) throw new Error("expected to join");

    const guest = await prisma.user.findUniqueOrThrow({
      where: { email: GUEST_EMAIL },
      select: { id: true, recruiterProfile: { select: { id: true } } },
    });
    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: OWNER_EMAIL },
      select: { recruiterProfile: { select: { id: true } } },
    });

    return {
      guestUserId: guest.id,
      guestRecruiterId: guest.recruiterProfile!.id,
      ownerRecruiterId: owner.recruiterProfile!.id,
    };
  };

  it("gives the new colleague the whole team, not just themselves", async () => {
    const { guestUserId, guestRecruiterId, ownerRecruiterId } = await joinGuest();

    const resolved = await scope.resolveRecruiterScope(guestUserId);

    expect(resolved).not.toBeNull();
    expect(resolved!.companyId).toBe(companyId);
    expect(resolved!.selfId).toBe(guestRecruiterId);
    expect([...resolved!.teamIds].sort()).toEqual(
      [guestRecruiterId, ownerRecruiterId].sort()
    );
  });

  it("gives the owner the new colleague too, so it reads both ways", async () => {
    const { guestRecruiterId, ownerRecruiterId } = await joinGuest();

    expect((await scope.recruiterTeamIds(ownerUserId)).sort()).toEqual(
      [guestRecruiterId, ownerRecruiterId].sort()
    );
  });

  it("keeps a recruiter with no company able to see their own rows", async () => {
    // Widening the scope to the company must never be a way to lose access to
    // your own data. Older accounts exist with no membership at all.
    const lone = await prisma.user.create({
      data: {
        email: OTHER_EMAIL,
        password: "x",
        role: "RECRUITER",
        recruiterProfile: { create: {} },
      },
      select: { id: true, recruiterProfile: { select: { id: true } } },
    });

    const resolved = await scope.resolveRecruiterScope(lone.id);

    expect(resolved).toEqual({
      selfId: lone.recruiterProfile!.id,
      teamIds: [lone.recruiterProfile!.id],
      companyId: null,
      role: null,
    });
  });

  it("names every member for things addressed to people, not filtered by them", async () => {
    const { guestUserId } = await joinGuest();

    expect((await scope.companyMemberUserIds(companyId)).sort()).toEqual(
      [ownerUserId, guestUserId].sort()
    );
  });

  it("returns nothing for an account that is not a recruiter", async () => {
    const candidate = await prisma.user.create({
      data: { email: OTHER_EMAIL, password: "x", role: "CANDIDATE" },
      select: { id: true },
    });

    expect(await scope.resolveRecruiterScope(candidate.id)).toBeNull();
    expect(await scope.recruiterTeamIds(candidate.id)).toEqual([]);
  });
});

describe("invitationUrl", () => {
  it("escapes the token, which is base64url and can contain - and _", () => {
    const previous = process.env.APP_URL;
    process.env.APP_URL = "https://example.test/";
    try {
      expect(invitations.invitationUrl("a+b/c=d")).toBe(
        "https://example.test/?equipe=a%2Bb%2Fc%3Dd"
      );
    } finally {
      process.env.APP_URL = previous;
    }
  });
});
