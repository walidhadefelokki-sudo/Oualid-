import { CompanyMemberRole } from "@prisma/client";
import prisma from "./prisma";

/**
 * Who a recruiter is allowed to see and act for.
 *
 * Every recruitment row — a Job, an Application, a CandidateScore, a
 * Preselection — carries the `recruiterId` of the person who created it, and
 * until team accounts existed that was the same thing as "my company's data",
 * because a company had exactly one member.
 *
 * It is not the same thing any more. An invited colleague has their own
 * RecruiterProfile, so a filter written as `recruiterId: mine` shows them an
 * empty dashboard on an account full of offers, and an ownership check written
 * as `job.recruiterId !== mine` refuses them a job their own company
 * published. The data belongs to the company; the id on the row only records
 * who touched it.
 *
 * So reads and permission checks go through `teamIds` — every recruiter
 * profile on the same company — and writes keep using `selfId`, so the trail
 * of who did what stays intact.
 */
export interface RecruiterScope {
  /** The caller's own recruiter profile id. New rows are attributed to this. */
  selfId: string;
  /**
   * Every recruiter profile id on the caller's company, including their own.
   *
   * Use for `where` filters (`recruiterId: { in: teamIds }`) and for ownership
   * checks (`teamIds.includes(row.recruiterId)`).
   */
  teamIds: string[];
  /** Null for a recruiter account with no company linked to it. */
  companyId: string | null;
  /** The caller's role on this company, or null when there is no company. */
  role: CompanyMemberRole | null;
}

/**
 * Resolves the caller's company scope, or null when the account is not a
 * recruiter at all.
 *
 * A recruiter with no company still resolves: `teamIds` is their own profile
 * alone and `companyId` is null. That case is rare — registration links a
 * company — but it exists for older accounts, and widening the scope must
 * never be a way to lose access to your own rows.
 */
export const resolveRecruiterScope = async (
  userId: string
): Promise<RecruiterScope | null> => {
  const profile = await prisma.recruiterProfile.findUnique({
    where: { userId },
    select: {
      id: true,
      companies: {
        // Oldest first, matching resolveMembership in the company controller:
        // an account on two companies resolves to the same one in both places.
        orderBy: { createdAt: "asc" },
        take: 1,
        select: { companyId: true, role: true },
      },
    },
  });

  if (!profile) return null;

  const membership = profile.companies[0];

  if (!membership) {
    return { selfId: profile.id, teamIds: [profile.id], companyId: null, role: null };
  }

  const members = await prisma.companyMember.findMany({
    where: { companyId: membership.companyId },
    select: { recruiterId: true },
  });

  return {
    selfId: profile.id,
    /* Deduplicated, and with the caller's own id guaranteed present.
     *
     * The unique constraint on (companyId, recruiterId) already prevents a
     * double row, and the caller's membership is one of the rows read above —
     * but an `in` list that silently drops the caller would lock a recruiter
     * out of their own offers, so it is cheaper to assert it than to debug it.
     */
    teamIds: [...new Set([profile.id, ...members.map((m) => m.recruiterId)])],
    companyId: membership.companyId,
    role: membership.role,
  };
};

/**
 * The team's recruiter profile ids, for a caller that only needs to read.
 *
 * Returns an empty array only when the account has no RecruiterProfile at all.
 * An empty `in` list matches nothing, which is the right answer there: there
 * is no recruitment data to scope to.
 */
export const recruiterTeamIds = async (userId: string): Promise<string[]> =>
  (await resolveRecruiterScope(userId))?.teamIds ?? [];

/**
 * The User ids of everybody on a company account.
 *
 * For things addressed to people rather than filtered by them — a notification
 * that somebody applied belongs on every colleague's bell, not only on the
 * bell of whoever happened to publish the offer.
 */
export const companyMemberUserIds = async (companyId: string): Promise<string[]> => {
  const members = await prisma.companyMember.findMany({
    where: { companyId },
    select: { recruiter: { select: { userId: true } } },
  });

  return [...new Set(members.map((m) => m.recruiter.userId))];
};
