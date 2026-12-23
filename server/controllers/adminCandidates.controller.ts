import { Request, Response, NextFunction } from "express";
import prisma from "../utils/prisma";
import { AppError } from "../middleware/error.middleware";
import { hasBuiltCv } from "../utils/cvFlags";

/**
 * Candidates, for the platform's own administrators.
 *
 * The Comptes screen answers "who has an account". This one answers the
 * question support actually gets asked — who is this person, how much have
 * they applied for, and where did those applications go. That last part was
 * reachable nowhere: `/admin/users/:id` counts a candidate's applications
 * but never says which offers they are, so an administrator taking a call
 * about "my application" had to go offer by offer through the Offres tab.
 *
 * Read-only on purpose. Changing a candidate's account is the Comptes
 * screen's job and already audited there; this one would only be a second
 * door onto the same thing.
 */

/** A page nobody asked a size for, and the largest one anybody may ask for. */
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

/** How many employers a list row names before it says "+n". */
const COMPANIES_SHOWN = 4;

/** The shape both the list and the detail return for one person. */
const profileSelect = {
  id: true,
  userId: true,
  headline: true,
  bio: true,
  phone: true,
  city: true,
  wilaya: true,
  country: true,
  skills: true,
  yearsExperience: true,
  currentJobTitle: true,
  desiredSalary: true,
  availableImmediately: true,
  linkedinUrl: true,
  githubUrl: true,
  portfolioUrl: true,
  resumeId: true,
  cvBuilderData: true,
  createdAt: true,
  updatedAt: true,
  /* Named field by field rather than included: an implicit include would
     fetch the password hash with the rest and ship it to the browser. */
  user: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      role: true,
      status: true,
      emailVerified: true,
      createdAt: true,
      deletedAt: true,
    },
  },
  resume: { select: { url: true, fileName: true } },
} as const;

/** One row of the list, with `cvBuilderData` reduced to the flag it stands for. */
const shape = (p: {
  cvBuilderData: unknown;
  resumeId: string | null;
  resume: { url: string; fileName: string | null } | null;
  [key: string]: unknown;
}) => {
  const { cvBuilderData, resumeId, resume, ...rest } = p;
  return {
    ...rest,
    hasUploadedCv: Boolean(resumeId),
    hasBuiltCv: hasBuiltCv(cvBuilderData),
    resumeUrl: resume?.url ?? null,
    resumeName: resume?.fileName ?? null,
  };
};

/**
 * Every candidate, paged, each with how many applications they have sent and
 * which employers received them.
 *
 * The employers come from a second query over the page's candidates rather
 * than a nested include per row: the page is bounded, so this is two queries
 * whatever the page size, and the alternative grows one query per candidate.
 */
export const listCandidates = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { q, wilaya, applied } = req.query as Record<string, string | undefined>;

    const page = Math.max(1, Math.trunc(Number(req.query.page)) || 1);
    const limitAsked = Math.trunc(Number(req.query.limit)) || DEFAULT_LIMIT;
    const limit = Math.min(Math.max(limitAsked, 1), MAX_LIMIT);

    const search = q?.trim();
    const contains = search ? { contains: search, mode: "insensitive" as const } : undefined;

    const where = {
      ...(contains
        ? {
            OR: [
              { user: { firstName: contains } },
              { user: { lastName: contains } },
              { user: { email: contains } },
              { currentJobTitle: contains },
              { headline: contains },
              { city: contains },
            ],
          }
        : {}),
      ...(wilaya ? { wilaya } : {}),
      /* "applied=yes" is the only filter worth having here: an administrator
         opening this screen is usually chasing one application, and the
         accounts that have never sent one are noise in that search. */
      ...(applied === "yes" ? { applications: { some: {} } } : {}),
      ...(applied === "no" ? { applications: { none: {} } } : {}),
    };

    const [total, profiles] = await Promise.all([
      prisma.candidateProfile.count({ where }),
      prisma.candidateProfile.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: { ...profileSelect, _count: { select: { applications: true } } },
      }),
    ]);

    const ids = profiles.map((p) => p.id);

    const applications = ids.length
      ? await prisma.application.findMany({
          where: { candidateId: { in: ids } },
          orderBy: { appliedAt: "desc" },
          select: {
            candidateId: true,
            appliedAt: true,
            job: { select: { company: { select: { id: true, name: true } } } },
          },
        })
      : [];

    /* Most recent employer first, each named once. Someone who applied four
       times to the same company applied to one place, and a row repeating
       that name four times would say otherwise. */
    const byCandidate = new Map<
      string,
      { lastAppliedAt: Date; companies: Array<{ id: string; name: string }> }
    >();

    for (const a of applications) {
      const entry = byCandidate.get(a.candidateId) ?? {
        lastAppliedAt: a.appliedAt,
        companies: [],
      };
      const company = a.job?.company;
      if (company && !entry.companies.some((c) => c.id === company.id)) {
        entry.companies.push({ id: company.id, name: company.name });
      }
      byCandidate.set(a.candidateId, entry);
    }

    const candidates = profiles.map((p) => {
      const { _count, ...profile } = p;
      const seen = byCandidate.get(p.id);
      const companies = seen?.companies ?? [];

      return {
        ...shape(profile),
        applicationCount: _count.applications,
        lastAppliedAt: seen?.lastAppliedAt ?? null,
        companyCount: companies.length,
        companies: companies.slice(0, COMPANIES_SHOWN),
      };
    });

    res.status(200).json({
      status: "success",
      results: candidates.length,
      data: { candidates, total, page, limit, totalPages: Math.ceil(total / limit) || 1 },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * One candidate, with every application they have sent.
 *
 * `id` is the candidate profile's, which is what the list returns and what
 * an Application points at. The account id is on the row as `userId` for
 * anything that needs the Comptes screen.
 */
export const getCandidate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const profile = await prisma.candidateProfile.findUnique({
      where: { id: req.params.id },
      select: {
        ...profileSelect,
        applications: {
          orderBy: { appliedAt: "desc" },
          select: {
            id: true,
            status: true,
            appliedAt: true,
            aiScore: true,
            finalScore: true,
            isPreselected: true,
            preselectionStatus: true,
            /* Where it went. The company comes off the offer rather than the
               recruiter, because the offer is what the candidate answered —
               a recruiter who has since moved company would otherwise make
               the row name an employer that never received it. */
            job: {
              select: {
                id: true,
                title: true,
                location: true,
                wilaya: true,
                type: true,
                status: true,
                company: { select: { id: true, name: true } },
              },
            },
            interviews: {
              where: { status: "SCHEDULED" },
              orderBy: { scheduledAt: "asc" },
              select: { id: true, scheduledAt: true, durationMinutes: true },
            },
          },
        },
      },
    });

    if (!profile) return next(new AppError("Candidat introuvable", 404));

    const { applications, ...rest } = profile;

    res.status(200).json({
      status: "success",
      data: {
        candidate: {
          ...shape(rest),
          applicationCount: applications.length,
          applications,
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * The wilayas candidates are actually in, for the filter.
 *
 * Read from the data rather than the constant list of 58: offering a wilaya
 * that would return nothing makes the filter look broken the first time
 * somebody uses it.
 */
export const listCandidateWilayas = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const rows = await prisma.candidateProfile.groupBy({
      by: ["wilaya"],
      where: { NOT: { wilaya: null } },
      _count: { _all: true },
      orderBy: { wilaya: "asc" },
    });

    res.status(200).json({
      status: "success",
      data: {
        wilayas: rows
          .filter((r) => r.wilaya)
          .map((r) => ({ wilaya: r.wilaya as string, count: r._count._all })),
      },
    });
  } catch (err) {
    next(err);
  }
};
