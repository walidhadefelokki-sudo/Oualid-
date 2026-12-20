import { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import { Prisma } from "@prisma/client";
import prisma from "../utils/prisma";
import { AppError } from "../middleware/error.middleware";
import { parseRichDescription, RichTextError } from "../utils/richText";
import { sendJobMatchEmail, sendJobPublishedEmail, deliverEmail } from "../utils/email";
import { notifyJobMatch } from "../services/notification.service";
import { consumePosting } from "../services/postingQuota.service";
import { getRecruiterPlan } from "../middleware/tier.middleware";
import { getMatchedJobsForCandidate } from "../services/jobMatch.service";
import { searchJobs } from "../services/jobSearch.service";
import { recruiterTeamIds } from "../utils/companyScope";

// Turns "Développeur Full Stack" into "developpeur-full-stack-a1b2c3" -
// the random suffix keeps the (unique) Job.slug collision-free without
// an extra DB round trip to check availability.
const slugify = (title: string) => {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  const suffix = crypto.randomBytes(3).toString("hex");
  return `${base || "job"}-${suffix}`;
};

/**
 * The public job list and search.
 *
 * The matching itself lives in jobSearch.service — this reads the query
 * string and nothing more.
 *
 * `title` is still accepted as a name for the search term. It is what the
 * frontend has always sent and it no longer describes what happens (the term
 * now reaches the description and the employer's name too), but breaking
 * every existing caller to rename a parameter would be a poor trade.
 *
 * The envelope keeps `results` and `data.jobs` so callers that predate
 * pagination are unaffected; the page counts are added beside them.
 */
export const getAllJobs = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const {
      q,
      title,
      location,
      type,
      experienceLevel,
      categoryId,
      categorySlug,
      wilaya,
      remote,
      salaryMin,
      featured,
      limit,
      page,
      perPage,
    } = req.query;

    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

    // `featured=true` drives the "Postes à la une" section; any other value is
    // ignored rather than treated as false, so an accidental ?featured=maybe
    // still returns the full list instead of silently filtering it.
    const featuredOnly = featured === "true" ? true : undefined;
    const remoteOnly = remote === "true" ? true : undefined;

    const salaryFloor = Number(salaryMin);

    /* `limit` predates pagination and means "give me this many", which is a
     * page size with no page. Both are accepted; perPage wins when sent. */
    const parsedLimit = Number(limit);
    const size = Number(perPage) || (Number.isFinite(parsedLimit) ? parsedLimit : undefined);

    const result = await searchJobs({
      q: str(q) ?? str(title),
      location: str(location),
      wilaya: str(wilaya),
      type: str(type),
      experienceLevel: str(experienceLevel),
      categoryId: str(categoryId),
      categorySlug: str(categorySlug),
      remote: remoteOnly,
      featured: featuredOnly,
      salaryMin: Number.isFinite(salaryFloor) ? salaryFloor : undefined,
      page: Number(page) || 1,
      perPage: size,
    });

    res.status(200).json({
      status: "success",
      results: result.jobs.length,
      data: {
        jobs: result.jobs,
        total: result.total,
        page: result.page,
        perPage: result.perPage,
        totalPages: result.totalPages,
        // True when nothing matched the words and the results below came from
        // similarity instead, so the page can say so rather than presenting a
        // guess as an answer.
        didYouMean: result.didYouMean,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const getRecruiterJobs = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      include: { recruiterProfile: true },
    });

    if (!user?.recruiterProfile) {
      return next(new AppError("Recruiter profile not found", 404));
    }

    /* The whole company's offers, not only this recruiter's.
     *
     * An invited colleague has their own RecruiterProfile, so filtering on
     * their own id showed them an empty dashboard on an account full of live
     * offers. The offers belong to the company; the id on the row records who
     * published them. */
    const teamIds = await recruiterTeamIds(req.user!.id);

    const jobs = await prisma.job.findMany({
      where: { recruiterId: { in: teamIds } },
      include: {
        // The sector, so the CV directory can group candidates by the kind of
        // work they applied for rather than only by the individual offer.
        category: { select: { name: true } },
        applications: {
          select: {
            status: true,
            aiScore: true,
            appliedAt: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const jobCards = jobs.map((job) => {
      const applications = job.applications;
      const applicationsCount = applications.length;

      const newCandidatesCount = applications.filter(
        (a) => a.appliedAt >= oneWeekAgo
      ).length;

      const scored = applications.filter((a) => a.aiScore != null);
      const averageMatch =
        scored.length > 0
          ? Math.round(
              scored.reduce((sum, a) => sum + (a.aiScore ?? 0), 0) /
                scored.length
            )
          : null;

      /* Counted here so the dashboard's headline figures need this one
       * request instead of one per offer.
       *
       * It used to fetch every offer, then every offer's applications, and
       * only then add them up — eight round trips on a seven-offer account,
       * each against a cold function, which is the eight seconds the
       * dashboard spent showing zeros. These two counts are the last
       * figures it was waiting for. */
      const hiredCount = applications.filter((a) => a.status === "HIRED").length;

      return {
        id: job.id,
        title: job.title,
        location: job.location,
        sector: job.category?.name ?? null,
        publishedAt: job.publishedAt,
        status: job.status,
        applicationsCount,
        newCandidatesCount,
        averageMatch,
        analysedCount: scored.length,
        hiredCount,
      };
    });

    res.status(200).json({
      status: "success",
      results: jobCards.length,
      data: { jobs: jobCards },
    });
  } catch (err) {
    next(err);
  }
};

export const getJob = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const job = await prisma.job.findUnique({
      where: { id: req.params.id },
      /* The whole Job row — the recruiter's edit form loads an offer through
       * here and needs every column — but only what a visitor is meant to see
       * of the employer. `company: true` sent the commercial register
       * number, the NIF and the plan to anyone who opened an advert, and
       * `recruiter: true` sent the recruiter's personal phone with it. This
       * response is public and edge-cached for a minute. */
      include: {
        company: {
          select: { id: true, name: true, slug: true, description: true, website: true, industry: true, size: true, foundedYear: true, country: true, city: true, verified: true, logo: { select: { url: true } } },
        },
        category: true,
      },
    });

    if (!job) {
      return next(new AppError("Job not found", 404));
    }

    // Public and identical for every visitor, and an ad campaign sends many
    // of them to the same offer at once. Letting Vercel's edge keep it for a
    // minute answers those from the nearest edge (Paris for Algeria) instead
    // of the function and the database each time. Browsers do not keep it
    // (max-age=0), and an edit to the offer shows within a minute.
    // Requests carrying an Authorization header are not cached by Vercel.
    res.set("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=600");
    res.status(200).json({
      status: "success",
      data: { job },
    });
  } catch (err) {
    next(err);
  }
};

export const createJob = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) return next(new AppError("User not authenticated", 401));

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { recruiterProfile: true },
    });

    if (!user?.recruiterProfile) {
      return next(new AppError("Only recruiters can post jobs", 403));
    }

    // A job must belong to a Company (required FK). Recruiters get one
    // created and linked via CompanyMember at registration time.
    const membership = await prisma.companyMember.findFirst({
      where: { recruiterId: user.recruiterProfile.id },
      include: { company: true },
    });
    if (!membership) {
      return next(new AppError("No company associated with this recruiter account", 400));
    }

    const plan = await getRecruiterPlan(req.user.id);

    const {
      title,
      description,
      descriptionRich,
      location,
      wilaya,
      country,
      remote,
      type,
      experienceLevel,
      vacancies,
      salaryMin,
      salaryMax,
      currency,
      categoryId,
      featured,
    } = req.body;

    /* The formatted description, if the editor sent one.
     *
     * Validated before anything else is touched, and the plain text derived
     * from it here rather than taken from the request: `description` is what
     * the AI analysis, the search index and the e-mails read, and letting the
     * browser send both halves separately would allow an advert that reads one
     * way on the page and another to the matching engine. */
    let rich;
    try {
      rich = parseRichDescription(descriptionRich);
    } catch (err) {
      if (err instanceof RichTextError) return next(new AppError(err.message, 400));
      throw err;
    }

    const descriptionText = rich ? rich.plainText : description;

    if (!title || !descriptionText || !location || !type || !experienceLevel) {
      return next(new AppError("title, description, location, type and experienceLevel are required", 400));
    }

    // Claimed after validation so a malformed request cannot burn a paid
    // credit: FREE is capped at one offer, PREMIUM spends a bought posting,
    // CORPORATE is unlimited.
    const posting = await consumePosting(membership.companyId);

    // Featured job limits
    let isFeatured = featured || false;
    if (isFeatured && plan === 'FREE') {
      isFeatured = false; // Free plan can't post featured jobs
    }
    if (isFeatured && plan === 'PREMIUM') {
      // Counted across the company, not per recruiter: the five "À la une"
      // placements are what the plan buys, and three colleagues sharing an
      // account should not get fifteen between them.
      const teamIds = await recruiterTeamIds(req.user.id);
      const featuredCount = await prisma.job.count({
        where: { recruiterId: { in: teamIds }, featured: true }
      });
      if (featuredCount >= 5) {
        isFeatured = false;
      }
    }

    let job;
    try {
      job = await prisma.job.create({
      data: {
        title,
        slug: slugify(title),
        description: descriptionText,
        descriptionRich: rich ? rich.doc : undefined,
        location,
        wilaya,
        country,
        remote: remote ?? false,
        type,
        experienceLevel,
        vacancies: vacancies ?? 1,
        salaryMin,
        salaryMax,
        currency: currency ?? "DZD",
        categoryId: categoryId || undefined,
        featured: isFeatured,
        recruiterId: user.recruiterProfile.id,
        companyId: membership.companyId,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
      });
    } catch (createErr) {
      // The credit was already claimed; hand it back rather than charge for an
      // offer that does not exist.
      await posting.refund();
      throw createErr;
    }

    /* Confirm to the recruiter that the offer is live.
     *
     * Awaited through deliverEmail rather than fired off: on Vercel the
     * function is frozen once the response is written, so an unawaited send
     * never completes. The wait is bounded and failures are swallowed, so a
     * mail problem still cannot fail a publish that already happened. */
    await deliverEmail("Job published", () =>
      sendJobPublishedEmail(user.email, {
        companyName: membership.company.name,
        jobTitle: job.title,
        city: job.location,
        publishedAt: job.publishedAt ?? undefined,
      })
    );

    // Background: Notify matching candidates
    (async () => {
      try {
        const matchingCandidates = await prisma.candidateProfile.findMany({
          where: {
            skills: {
              hasSome: title.split(' ')
            }
          },
          include: { user: true }
        });

        // One insert for the whole batch rather than a round trip per
        // candidate, and in French like every other notification — these
        // were the only English ones in the app.
        await notifyJobMatch({
          candidateUserIds: matchingCandidates.map((c) => c.userId),
          jobTitle: job.title,
          company: membership.company.name,
        });

        for (const candidate of matchingCandidates) {
          await sendJobMatchEmail(
            candidate.user.email, 
            job.title, 
            membership.company.name, 
            job.id
          );
        }
      } catch (err) {
        console.error('Error in job match background task:', err);
      }
    })();

    res.status(201).json({
      status: "success",
      data: { job },
    });
  } catch (err) {
    next(err);
  }
};

export const updateJob = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const job = await prisma.job.findUnique({ where: { id: req.params.id } });

    if (!job) return next(new AppError("Job not found", 404));

    /* Ownership is the company's, not the individual recruiter's.
     *
     * An offer published by a colleague is still this company's offer, so the
     * check is membership of the team that owns it rather than equality with
     * the caller's own profile id. */
    const teamIds = await recruiterTeamIds(req.user!.id);

    if (!teamIds.includes(job.recruiterId) && req.user!.role !== 'ADMIN') {
      return next(new AppError("You stay in your lane! (Unauthorized)", 403));
    }

    const {
      title,
      description,
      descriptionRich,
      location,
      wilaya,
      country,
      remote,
      type,
      experienceLevel,
      vacancies,
      salaryMin,
      salaryMax,
      currency,
      status,
      expiresAt,
      categoryId,
      featured,
    } = req.body;

    /* Three cases, and they are different on purpose.
     *
     *   a document  -> store it, and derive `description` from it
     *   null        -> the recruiter went back to plain text; clear the
     *                  column so the offer renders from `description` again
     *   not sent    -> a PATCH about something else entirely (status,
     *                  featured). Leave both columns alone. */
    let rich;
    try {
      rich = parseRichDescription(descriptionRich);
    } catch (err) {
      if (err instanceof RichTextError) return next(new AppError(err.message, 400));
      throw err;
    }

    const clearingRich = descriptionRich === null;

    // "À la une" is a paid placement, so promoting an existing job goes
    // through the same plan rules as creating one — otherwise a FREE
    // recruiter could post normally and then PATCH featured:true.
    // `undefined` means "not sent", which leaves the current value alone.
    let nextFeatured: boolean | undefined = undefined;
    if (featured !== undefined) {
      const plan = await getRecruiterPlan(req.user!.id);
      nextFeatured = Boolean(featured);

      if (nextFeatured && plan === "FREE") {
        return next(
          new AppError("Featured jobs require a Premium or Corporate plan.", 403)
        );
      }

      if (nextFeatured && plan === "PREMIUM" && !job.featured) {
        const featuredCount = await prisma.job.count({
          where: { recruiterId: { in: teamIds }, featured: true },
        });
        if (featuredCount >= 5) {
          return next(
            new AppError(
              "Premium plan allows 5 featured jobs. Upgrade to Corporate for more.",
              403
            )
          );
        }
      }
    }

    const updatedJob = await prisma.job.update({
      where: { id: req.params.id },
      data: {
        title,
        description: rich ? rich.plainText : description,
        descriptionRich: rich ? rich.doc : clearingRich ? Prisma.DbNull : undefined,
        location,
        wilaya,
        country,
        remote,
        type,
        experienceLevel,
        vacancies,
        salaryMin,
        salaryMax,
        currency,
        status,
        expiresAt,
        categoryId,
        featured: nextFeatured,
      },
    });

    res.status(200).json({
      status: "success",
      data: { job: updatedJob },
    });
  } catch (err) {
    next(err);
  }
};

export const deleteJob = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const job = await prisma.job.findUnique({ where: { id: req.params.id } });

    if (!job) return next(new AppError("Job not found", 404));

    // The company's offer, so any member of the account may remove it.
    const teamIds = await recruiterTeamIds(req.user!.id);

    if (!teamIds.includes(job.recruiterId) && req.user!.role !== 'ADMIN') {
      return next(new AppError("Unauthorized", 403));
    }

    await prisma.job.delete({ where: { id: req.params.id } });

    res.status(204).json({
      status: "success",
      data: null,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Offers ranked against the signed-in candidate's own profile.
 *
 * Returns the same job shape as the public list, so the landing page can swap
 * these in for the featured ones without a second mapper — plus a `reasons`
 * array, which is the point: the candidate is shown why each offer is here.
 *
 * An empty array is a real answer, not a failure. A candidate who has not
 * filled in skills, a job title or a wilaya has nothing to match on, and the
 * caller falls back to the ordinary featured list.
 */
export const getMatchedJobs = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 6, 20);
    const matches = await getMatchedJobsForCandidate(req.user!.id, limit);

    res.status(200).json({
      status: "success",
      results: matches.length,
      data: {
        jobs: matches.map(({ job, reasons }) => ({
          id: job.id,
          title: job.title,
          slug: job.slug,
          description: job.description,
          location: job.location,
          wilaya: job.wilaya,
          remote: job.remote,
          type: job.type,
          experienceLevel: job.experienceLevel,
          salaryMin: job.salaryMin,
          salaryMax: job.salaryMax,
          currency: job.currency,
          featured: job.featured,
          urgent: job.urgent,
          publishedAt: job.publishedAt,
          createdAt: job.createdAt,
          company: job.company,
          category: job.category,
          /** Why this one matched — short, human phrases. */
          matchReasons: reasons,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
};
