import { Request, Response, NextFunction } from "express";
import { CompanyMemberRole, Prisma } from "@prisma/client";
import prisma from "../utils/prisma";
import { AppError } from "../middleware/error.middleware";
import { validateAvatarUpload } from "../middleware/mediaUpload.middleware";
import {
  AVATAR_BUCKET,
  buildObjectPath,
  getPublicUrl,
  removeObject,
  uploadObject,
} from "../utils/supabaseStorage";
import { destroyCloudinaryAsset } from "../utils/cloudinary";
import { getPostingQuota } from "../services/postingQuota.service";
import {
  acceptCompanyInvitation,
  invitationUrl,
  isInvitableRole,
  issueCompanyInvitation,
  lookupCompanyInvitation,
  normaliseEmail,
} from "../services/companyInvitation.service";
import { deliverEmail, sendCompanyInvitationEmail } from "../utils/email";
import { checkPassword } from "../utils/passwordPolicy";
import { getRecruiterPlan } from "../middleware/tier.middleware";
import { mapPlanToTier, signToken } from "./auth.controller";

/**
 * Who administers the account itself, as opposed to working on it.
 *
 * These two may invite and remove colleagues and edit the company profile.
 * A recruiter or an HR manager does everything the day-to-day job needs —
 * publish offers, read candidatures, run the filtrage IA, preselect, score —
 * but deciding who else gets the keys, and what the company is called,
 * belongs to the owner and to whoever they deliberately made an
 * administrator.
 */
const ACCOUNT_ADMINS: CompanyMemberRole[] = ["OWNER", "ADMIN"];

/** Why a link did not work, in the words the recipient sees. */
const INVITATION_REFUSALS: Record<string, string> = {
  invalid: "Ce lien d'invitation n'est pas valide.",
  expired: "Cette invitation a expiré. Demandez à votre collègue de la renvoyer.",
  revoked: "Cette invitation a été annulée.",
  accepted: "Cette invitation a déjà été utilisée. Connectez-vous avec votre mot de passe.",
};

/**
 * The recruiter's own company profile.
 *
 * There were no company endpoints at all: the profile page rendered hardcoded
 * values ("TechDz Solutions", "techdz.com") and its Save button called the
 * candidate profile update, so a recruiter editing their company was writing
 * to a candidate record that did not exist for them.
 */

const companySelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  website: true,
  industry: true,
  size: true,
  foundedYear: true,
  country: true,
  city: true,
  address: true,
  phone: true,
  plan: true,
  verified: true,
  postingCredits: true,
  logo: { select: { id: true, url: true } },
} satisfies Prisma.CompanySelect;

/**
 * Resolves the caller's company and their role in it.
 *
 * A recruiter reaches their company through RecruiterProfile → CompanyMember,
 * and the membership carries the role, so editing rights are decided by the
 * relationship rather than by anything the client sends.
 */
const resolveMembership = async (userId: string) => {
  const membership = await prisma.companyMember.findFirst({
    where: { recruiter: { userId } },
    orderBy: { createdAt: "asc" },
    include: { company: { select: companySelect } },
  });

  if (!membership) {
    throw new AppError("No company is attached to this account.", 404);
  }

  return membership;
};

export const getMyCompany = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const membership = await resolveMembership(req.user!.id);

    // Sent with the company so the dashboard can say what the recruiter may
    // publish without a second round trip — and say it using the same rule the
    // server enforces, rather than its own copy of it.
    const quota = await getPostingQuota(membership.companyId);

    res.status(200).json({
      status: "success",
      data: { company: membership.company, memberRole: membership.role, quota },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Who actually belongs to this company.
 *
 * The settings screen used to list three invented colleagues — "Walid
 * Hadef", "Amine Ben", "Sara Dz", with @company.dz addresses — hardcoded in
 * the dashboard and shown identically to every account on the platform.
 * This returns the real CompanyMember rows, which for most companies is one
 * person: the owner.
 *
 * Pending invitations come back alongside them, because an owner who has just
 * invited somebody needs to see that it is waiting rather than wonder whether
 * the click did anything.
 */
export const getMyCompanyMembers = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const membership = await resolveMembership(req.user!.id);

    const [members, invitations] = await Promise.all([
      prisma.companyMember.findMany({
        where: { companyId: membership.companyId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          role: true,
          createdAt: true,
          recruiter: {
            select: {
              // Explicit: a member list has no business carrying password
              // hashes or anything else off the user record.
              user: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  email: true,
                  status: true,
                },
              },
            },
          },
        },
      }),

      /* Still waiting. An expired invitation is left out rather than listed as
       * pending: the link no longer works, so showing it would tell the owner
       * somebody can still join when they cannot. */
      prisma.companyInvitation.findMany({
        where: {
          companyId: membership.companyId,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          role: true,
          createdAt: true,
          expiresAt: true,
          invitedBy: { select: { firstName: true, lastName: true } },
        },
      }),
    ]);

    res.status(200).json({
      status: "success",
      data: {
        // Who may invite or remove, so the panel can hide the buttons it would
        // only be refused for. The server decides either way.
        canManageTeam:
          ACCOUNT_ADMINS.includes(membership.role) || req.user!.role === "ADMIN",
        invitations: invitations.map((i) => ({
          id: i.id,
          email: i.email,
          role: i.role,
          sentAt: i.createdAt,
          expiresAt: i.expiresAt,
          invitedByName:
            [i.invitedBy?.firstName, i.invitedBy?.lastName].filter(Boolean).join(" ").trim() ||
            null,
        })),
        members: members.map((m) => ({
          id: m.id,
          role: m.role,
          joinedAt: m.createdAt,
          name:
            [m.recruiter.user.firstName, m.recruiter.user.lastName]
              .filter(Boolean)
              .join(" ")
              .trim() || m.recruiter.user.email,
          email: m.recruiter.user.email,
          status: m.recruiter.user.status,
          isYou: m.recruiter.user.id === req.user!.id,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
};

export const updateMyCompany = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const membership = await resolveMembership(req.user!.id);

    /* The owner and anyone they made an administrator.
     *
     * Not every member: a recruiter working under the account is there to work
     * on offers, and the company's name, logo and sector are the account's
     * identity rather than part of that work. An invited administrator is
     * exactly the person the owner chose to share that with.
     */
    if (!ACCOUNT_ADMINS.includes(membership.role) && req.user!.role !== "ADMIN") {
      return next(
        new AppError(
          "Seul le propriétaire ou un administrateur du compte peut modifier ce profil.",
          403
        )
      );
    }

    const body = req.body as Record<string, unknown>;
    const data: Prisma.CompanyUpdateInput = {};

    const text = (value: unknown) => {
      const v = typeof value === "string" ? value.trim() : "";
      return v.length ? v : null;
    };

    // Only fields actually sent are touched, so a partial save cannot blank
    // out everything the form did not include.
    if (body.name !== undefined) {
      const name = text(body.name);
      if (!name) return next(new AppError("The company name is required.", 400));
      data.name = name;
    }
    if (body.description !== undefined) data.description = text(body.description);
    if (body.industry !== undefined) data.industry = text(body.industry);
    if (body.size !== undefined) data.size = text(body.size);
    if (body.country !== undefined) data.country = text(body.country);
    if (body.city !== undefined) data.city = text(body.city);
    if (body.address !== undefined) data.address = text(body.address);

    /* Digits, spaces and the usual punctuation only, and at least eight
     * digits: an Algerian landline is nine ("023 45 67 89") and a mobile ten,
     * so eight is below anything real while still accepting a number written
     * with a country code, dots or dashes. The format itself is left alone —
     * refusing "+213 555 00 00 00" because it is not "0555000000" teaches
     * people the form is broken. */
    if (body.phone !== undefined) {
      const phone = text(body.phone);
      if (phone && (/[^\d\s+().-]/.test(phone) || phone.replace(/\D/g, "").length < 8)) {
        return next(new AppError("Entrez un numéro de téléphone valide.", 400));
      }
      data.phone = phone;
    }

    if (body.website !== undefined) {
      const website = text(body.website);
      if (website && !/^https?:\/\/\S+\.\S+/.test(website)) {
        return next(new AppError("The website must be a full URL, starting with http:// or https://", 400));
      }
      data.website = website;
    }

    if (body.foundedYear !== undefined) {
      const year = Number(body.foundedYear);
      if (body.foundedYear === null || body.foundedYear === "") {
        data.foundedYear = null;
      } else if (!Number.isInteger(year) || year < 1800 || year > new Date().getFullYear()) {
        return next(new AppError("Enter a valid founding year.", 400));
      } else {
        data.foundedYear = year;
      }
    }

    const company = await prisma.company.update({
      where: { id: membership.companyId },
      data,
      select: companySelect,
    });

    res.status(200).json({ status: "success", data: { company } });
  } catch (err) {
    next(err);
  }
};

/**
 * Uploads or replaces the company logo.
 *
 * Proxied through this server rather than uploaded directly: a logo is capped
 * at 4 MB, comfortably under the ~4.5 MB a Vercel function accepts as a request
 * body, and handling the bytes here means the file signature is checked before
 * anything is stored rather than after.
 */
export const updateMyCompanyLogo = async (req: Request, res: Response, next: NextFunction) => {
  let storedPath: string | null = null;

  try {
    const membership = await resolveMembership(req.user!.id);

    if (!ACCOUNT_ADMINS.includes(membership.role) && req.user!.role !== "ADMIN") {
      return next(
        new AppError(
          "Seul le propriétaire ou un administrateur du compte peut changer le logo.",
          403
        )
      );
    }

    // Throws a 400 for the wrong format, an empty file, or bytes that do not
    // match the extension they claim.
    const image = validateAvatarUpload(req.file);

    const previousLogoId = membership.company.logo?.id ?? null;

    storedPath = await uploadObject({
      bucket: AVATAR_BUCKET,
      path: buildObjectPath(`company-${membership.companyId}`, image.extension),
      buffer: image.buffer,
      mimeType: image.mimeType,
    });

    let company;
    try {
      company = await prisma.$transaction(async (tx) => {
        const asset = await tx.fileAsset.create({
          data: {
            url: getPublicUrl(AVATAR_BUCKET, storedPath!),
            provider: "supabase",
            publicId: storedPath!,
            fileName: image.fileName,
            mimeType: image.mimeType,
            extension: image.extension,
            size: image.size,
          },
        });

        return tx.company.update({
          where: { id: membership.companyId },
          data: { logoId: asset.id },
          select: companySelect,
        });
      });
    } catch (dbErr) {
      // Written but unreferenced. Remove it rather than leave a stray file.
      await removeObject(AVATAR_BUCKET, storedPath);
      throw dbErr;
    }

    // Only now is the old logo safe to release.
    if (previousLogoId && previousLogoId !== company.logo?.id) {
      const previous = await prisma.fileAsset.findUnique({ where: { id: previousLogoId } });

      if (previous?.provider === "supabase" && previous.publicId) {
        await removeObject(AVATAR_BUCKET, previous.publicId);
      } else if (previous?.provider === "cloudinary") {
        await destroyCloudinaryAsset(previous.publicId, "image");
      }

      await prisma.fileAsset.delete({ where: { id: previousLogoId } }).catch(() => null);
    }

    res.status(200).json({ status: "success", data: { company } });
  } catch (err) {
    next(err);
  }
};

/**
 * Everything the recruiter's own subscription panel needs, in one call.
 *
 * Only reports what is actually recorded. A company that has never had its
 * plan changed has no Subscription row at all — it is on the default FREE
 * plan, which has no term and no expiry — so `current` is null there rather
 * than an invented start date.
 *
 * `status` is recomputed from endsAt instead of being read straight off the
 * row: nothing expires a subscription on a schedule, so a row can still say
 * ACTIVE weeks after its term ended. Whoever reads this should see the term,
 * not the stale flag.
 */
export const getMySubscription = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const membership = await resolveMembership(req.user!.id);
    const companyId = membership.companyId;

    const [company, quota, subscriptions, jobsByStatus, applications] = await Promise.all([
      prisma.company.findUnique({
        where: { id: companyId },
        select: { plan: true, postingCredits: true, verified: true, createdAt: true },
      }),
      getPostingQuota(companyId),
      prisma.subscription.findMany({
        where: { companyId },
        orderBy: { startsAt: "desc" },
        include: {
          payments: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              amount: true,
              currency: true,
              method: true,
              status: true,
              paidAt: true,
              createdAt: true,
            },
          },
        },
      }),
      prisma.job.groupBy({
        by: ["status"],
        where: { companyId },
        _count: { _all: true },
      }),
      prisma.application.count({ where: { job: { companyId } } }),
    ]);

    if (!company) {
      return next(new AppError("No company is attached to this account.", 404));
    }

    const now = Date.now();

    const withEffectiveStatus = subscriptions.map((sub) => ({
      ...sub,
      // CANCELLED stays cancelled; only an ACTIVE row can have quietly lapsed.
      status:
        sub.status === "ACTIVE" && sub.endsAt.getTime() < now ? "EXPIRED" : sub.status,
    }));

    /* How this plan is actually limited, so the panel stops presenting all
     * three the same way:
     *   free       one offer, no expiry
     *   offers     a balance of annonces, spent not timed — no expiry either
     *   annual     a yearly term that runs out
     * Only "annual" has a term to show or count down. Older FREE and PREMIUM
     * rows exist from when every plan change wrote one; they stay in the
     * history, but they are not treated as a term that is running. */
    const limitModel =
      company.plan === "CORPORATE" ? "annual" : company.plan === "PREMIUM" ? "offers" : "free";

    const current =
      limitModel === "annual"
        ? (withEffectiveStatus.find(
            (sub) => sub.status === "ACTIVE" && sub.plan === company.plan
          ) ?? null)
        : null;

    const daysRemaining = current
      ? Math.max(0, Math.ceil((current.endsAt.getTime() - now) / 86_400_000))
      : null;

    res.status(200).json({
      status: "success",
      data: {
        plan: company.plan,
        limitModel,
        verified: company.verified,
        memberSince: company.createdAt,
        quota,
        current,
        daysRemaining,
        history: withEffectiveStatus,
        usage: {
          jobs: jobsByStatus.reduce(
            (acc, row) => {
              acc.total += row._count._all;
              acc.byStatus[row.status] = row._count._all;
              return acc;
            },
            { total: 0, byStatus: {} as Record<string, number> }
          ),
          applications,
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

/* -------------------------------------------------------------------------- */
/*                          Gestion d'équipe — invitations                     */
/* -------------------------------------------------------------------------- */

/**
 * Invites a colleague by email.
 *
 * Only an owner or an admin of the company may do it. A recruiter working
 * under the account is there to work on offers, not to decide who else gets
 * the keys to it.
 *
 * The invitation is written before the email goes out, so a link can never
 * arrive pointing at a token that was never stored. Mail failure does not
 * fail the request: the invitation exists, the owner can see it pending and
 * send it again.
 */
export const inviteCompanyMember = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const membership = await resolveMembership(req.user!.id);

    if (!ACCOUNT_ADMINS.includes(membership.role) && req.user!.role !== "ADMIN") {
      return next(
        new AppError("Seul le propriétaire du compte peut inviter un collègue.", 403)
      );
    }

    const email = normaliseEmail(req.body?.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return next(new AppError("Entrez une adresse e-mail valide.", 400));
    }

    /* Defaults to ADMIN, which is full access short of owning the account.
     *
     * The narrowest default would be the safer-looking choice, but it is the
     * wrong one here: the point of inviting somebody is that they work on this
     * account as an equal, and an invitation is sent deliberately by an owner
     * to a colleague they already trust. An owner who wants to hand out less
     * picks RECRUITER or HR_MANAGER in the form.
     */
    const role = isInvitableRole(req.body?.role) ? req.body.role : "ADMIN";

    const issued = await issueCompanyInvitation({
      companyId: membership.companyId,
      email,
      role,
      invitedById: req.user!.id,
    });

    // Compared rather than negated: the project compiles without
    // strictNullChecks, where `!result.ok` does not narrow the union.
    if (issued.ok === false) {
      return next(
        new AppError(
          issued.reason === "already-member"
            ? "Cette personne fait déjà partie de votre équipe."
            : "Cette adresse est déjà rattachée à un autre compte entreprise.",
          400,
          issued.reason === "already-member" ? "ALREADY_MEMBER" : "ALREADY_ELSEWHERE"
        )
      );
    }

    const account = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    const inviter = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { firstName: true, lastName: true },
    });

    /* Awaited through deliverEmail rather than fired off: on Vercel the
     * function is frozen as soon as the response is written, so an unawaited
     * send never completes. The wait is bounded and failures are swallowed. */
    await deliverEmail("Company invitation", () =>
      sendCompanyInvitationEmail(email, {
        companyName: membership.company.name,
        inviterName: [inviter?.firstName, inviter?.lastName].filter(Boolean).join(" "),
        role,
        acceptUrl: invitationUrl(issued.token),
        hasAccount: !!account,
      })
    );

    res.status(201).json({
      status: "success",
      data: { invitation: { id: issued.invitationId, email, role } },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Cancels an invitation that has not been accepted.
 *
 * Revoked rather than deleted: the row is the record that the address was
 * invited at all, and an owner who mistypes an address should be able to see
 * what they sent and to whom.
 */
export const revokeCompanyInvitation = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const membership = await resolveMembership(req.user!.id);

    if (!ACCOUNT_ADMINS.includes(membership.role) && req.user!.role !== "ADMIN") {
      return next(
        new AppError("Seul le propriétaire du compte peut annuler une invitation.", 403)
      );
    }

    // Scoped to this company, so an id guessed from another account's
    // invitation cannot be cancelled from here.
    const result = await prisma.companyInvitation.updateMany({
      where: {
        id: req.params.id,
        companyId: membership.companyId,
        acceptedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    if (result.count === 0) {
      return next(new AppError("Cette invitation n'est plus en attente.", 404));
    }

    res.status(200).json({ status: "success", data: null });
  } catch (err) {
    next(err);
  }
};

/**
 * Removes a colleague from the company account.
 *
 * The person keeps their login; only their access to this company goes.
 *
 * Their work does not go with them. A Job, an Application and a Preselection
 * each carry the recruiter id of whoever created it, and the dashboard reads
 * the company's data by that set of ids — so simply deleting the membership
 * would drop every offer they had published out of the company's list while
 * leaving it live on the site, still collecting applications nobody could
 * see. The rows are handed to the owner instead, in the same transaction as
 * the removal, because the work belongs to the company either way.
 *
 * The owner cannot be removed — a company with no owner has nobody who can
 * edit it or invite anybody back — and nobody can remove themselves, which
 * would lock the account behind an account that no longer reaches it.
 */
export const removeCompanyMember = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const membership = await resolveMembership(req.user!.id);

    if (!ACCOUNT_ADMINS.includes(membership.role) && req.user!.role !== "ADMIN") {
      return next(
        new AppError("Seul le propriétaire du compte peut retirer un membre.", 403)
      );
    }

    const target = await prisma.companyMember.findFirst({
      where: { id: req.params.id, companyId: membership.companyId },
      select: { id: true, role: true, recruiterId: true },
    });

    if (!target) return next(new AppError("Ce membre est introuvable.", 404));
    if (target.role === "OWNER") {
      return next(
        new AppError("Le propriétaire du compte ne peut pas être retiré.", 400)
      );
    }
    if (target.recruiterId === membership.recruiterId) {
      return next(new AppError("Vous ne pouvez pas vous retirer vous-même.", 400));
    }

    // Where their work goes. The owner always exists — a company is created
    // with one — so there is always somebody on the account to hand it to.
    const owner = await prisma.companyMember.findFirst({
      where: { companyId: membership.companyId, role: "OWNER" },
      select: { recruiterId: true },
    });

    if (!owner) {
      return next(
        new AppError("Ce compte n'a pas de propriétaire. Contactez le support.", 409)
      );
    }

    await prisma.$transaction([
      prisma.job.updateMany({
        // Scoped to this company as well as to the person: an account on two
        // companies must not have the other one's offers reassigned here.
        where: { companyId: membership.companyId, recruiterId: target.recruiterId },
        data: { recruiterId: owner.recruiterId },
      }),
      prisma.application.updateMany({
        where: {
          recruiterId: target.recruiterId,
          job: { companyId: membership.companyId },
        },
        data: { recruiterId: owner.recruiterId },
      }),
      prisma.preselection.updateMany({
        where: {
          recruiterId: target.recruiterId,
          application: { job: { companyId: membership.companyId } },
        },
        data: { recruiterId: owner.recruiterId },
      }),
      prisma.companyMember.delete({ where: { id: target.id } }),
    ]);

    res.status(200).json({ status: "success", data: null });
  } catch (err) {
    next(err);
  }
};

/* -------------------------------------------------------------------------- */
/*            The invited colleague's side — no session yet, by definition     */
/* -------------------------------------------------------------------------- */

/**
 * What the invitation link shows before anything is committed.
 *
 * Public: whoever opens the link has no account yet in the normal case, so
 * there is nothing to authenticate. The token is the credential, and it only
 * reveals the company's name, the role and the address it was sent to.
 */
export const getCompanyInvitation = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const result = await lookupCompanyInvitation(req.params.token);

    if (result.ok === false) {
      return next(
        new AppError(INVITATION_REFUSALS[result.reason], 400, result.reason.toUpperCase())
      );
    }

    res.status(200).json({ status: "success", data: { invitation: result.preview } });
  } catch (err) {
    next(err);
  }
};

/**
 * Accepts the invitation: sets the password and joins the company.
 *
 * Answers with a session, so the colleague lands straight in the dashboard
 * rather than being handed back to a login form immediately after choosing the
 * password they just typed.
 */
export const acceptCompanyInvitationHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const token = req.params.token;

    // What the link asks for depends on whether the address already has an
    // account, so the shape of the request is checked against the invitation
    // rather than against the body alone.
    const preview = await lookupCompanyInvitation(token);
    if (preview.ok === false) {
      return next(
        new AppError(INVITATION_REFUSALS[preview.reason], 400, preview.reason.toUpperCase())
      );
    }

    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!preview.preview.hasAccount) {
      const check = checkPassword(password);
      if (!check.ok) return next(new AppError(check.message!, 400));

      if (!String(req.body?.firstName ?? "").trim()) {
        return next(new AppError("Votre prénom est requis.", 400));
      }
    }

    const accepted = await acceptCompanyInvitation({
      token,
      firstName: req.body?.firstName,
      lastName: req.body?.lastName,
      password,
    });

    if (accepted.ok === false) {
      return next(
        new AppError(
          accepted.reason === "not-a-recruiter"
            ? "Cette adresse est déjà utilisée par un compte candidat. Invitez une autre adresse."
            : accepted.reason === "already-elsewhere"
              ? "Cette adresse est déjà rattachée à un autre compte entreprise."
              : INVITATION_REFUSALS[accepted.reason],
          400,
          accepted.reason.toUpperCase()
        )
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: accepted.userId },
      select: {
        id: true,
        email: true,
        role: true,
        firstName: true,
        lastName: true,
        emailVerified: true,
      },
    });

    // Same shape as register and login, so the client stores one kind of
    // session whichever door the recruiter came through.
    res.status(200).json({
      status: "success",
      token: signToken(accepted.userId, "RECRUITER"),
      data: {
        companyName: accepted.companyName,
        user: {
          ...user,
          recruiterTier: mapPlanToTier(await getRecruiterPlan(accepted.userId)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
};
