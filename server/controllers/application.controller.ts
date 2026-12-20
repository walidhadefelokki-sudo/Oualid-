import { Request, Response, NextFunction } from "express";
import prisma from "../utils/prisma";
import { AppError } from "../middleware/error.middleware";
import aiAnalysisService from "../services/aiAnalysis.service";
import { ApplicationStatus } from "@prisma/client";
import {
  sendApplicationSentEmail,
  sendNewApplicationEmail,
  sendApplicationAcceptedEmail,
  sendApplicationRejectedEmail,
  deliverEmail,
} from "../utils/email";
import {
  notifyApplicationStatus,
  notifyNewApplication,
} from "../services/notification.service";
import { searchCvDirectory } from "../services/cvDirectory.service";
import { companyMemberUserIds, recruiterTeamIds } from "../utils/companyScope";
import { getRecruiterPlan } from "../middleware/tier.middleware";
import { parseInterviewSlot, InterviewSlotError } from "../utils/interviewSlot";

export const applyToJob = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { jobId, coverLetter } = req.body;
    const candidateId = req.user!.id;

    const job = await prisma.job.findUnique({
      where: { id: jobId },
      include: {
        // `plan` as well as the name: a Corporate employer requires the
        // candidate's quiz before the application is accepted.
        company: { select: { name: true, plan: true } },
        recruiter: {
          select: {
            userId: true,
            // Needed to write to them. A suspended or deleted recruiter is
            // read here and skipped below rather than excluded by the query,
            // because the application itself must still be saved.
            user: {
              select: {
                email: true,
                firstName: true,
                status: true,
                deletedAt: true,
              },
            },
          },
        },
      },
    });

    if (!job) {
      return next(new AppError("Job not found", 404));
    }

    const user = await prisma.user.findUnique({
      where: { id: candidateId },
      include: { candidateProfile: true },
    });

    if (!user?.candidateProfile) {
      return next(new AppError("Only candidates can apply to jobs", 403));
    }

    // Check if already applied
    const existingApplication = await prisma.application.findFirst({
      where: { jobId, candidateId: user.candidateProfile.id },
    });

    if (existingApplication) {
      return next(new AppError("You have already applied for this job", 400));
    }

    if (!user.candidateProfile.resumeId) {
      /* All three languages, and the way to fix it.
       *
       * This endpoint has no language to answer in — the dashboard and the
       * landing page both show whatever it says, whichever language the
       * person is reading the site in — so saying it once in each is what
       * reaches everybody. "Upload your CV" on its own left people looking
       * for a button the apply dialog does not have, so each line names
       * where it is and what it accepts.
       *
       * Split across lines rather than run together: on its own line the
       * Arabic is laid out as a single right-to-left run, instead of
       * fighting the two Latin sentences for direction. */
      return next(
        new AppError(
          "Ajoutez d'abord votre CV à votre profil : ouvrez « Mon profil », puis « Téléverser un CV » au format PDF, DOC ou DOCX, et revenez postuler." +
            "\n" +
            "Add your CV to your profile first: open \"My profile\", then \"Upload CV\" as a PDF, DOC or DOCX file, and come back to apply." +
            "\n" +
            "أضف سيرتك الذاتية إلى ملفك أولاً: افتح «ملفي الشخصي» ثم «رفع السيرة الذاتية» بصيغة PDF أو DOC أو DOCX، ثم عد للترشح.",
          400,
          "CV_REQUIRED"
        )
      );
    }

    /* A Corporate employer receives its candidates with their quiz answers.
     *
     * The quiz belongs to the candidate rather than to the offer — one
     * assessment per person, reused across applications — so this asks
     * whether they have completed theirs, not whether they completed one
     * for this job. Someone who has already taken it applies as before.
     *
     * Checked here rather than only in the apply dialog, because the
     * dialog is a convenience and this endpoint is the rule: an
     * application posted directly would otherwise reach a Corporate
     * recruiter with nothing attached, which is the one thing this
     * requirement exists to prevent.
     *
     * `code` is given so the browser can send the candidate to the quiz
     * instead of showing them a sentence they cannot act on. */
    if (job.company.plan === "CORPORATE") {
      const quiz = await prisma.quiz.findUnique({
        where: { candidateId },
        select: { status: true, attempt: { select: { id: true } } },
      });

      // SUBMITTED or REVIEWED: both mean the candidate has answered. A quiz
      // that is only GENERATED or IN_PROGRESS has no answers to send on.
      const finished =
        !!quiz?.attempt &&
        (quiz.status === "SUBMITTED" || quiz.status === "REVIEWED");

      if (!finished) {
        return next(
          new AppError(
            `${job.company.name} demande à ses candidats de passer le quiz d'évaluation avant de postuler.`,
            400,
            "QUIZ_REQUIRED"
          )
        );
      }
    }

    const application = await prisma.application.create({
      data: {
        jobId,
        candidateId: user.candidateProfile.id,
        recruiterId: job.recruiterId,
        coverLetter,
        cvId: user.candidateProfile.resumeId,
      },
    });

    // Run AI analysis in the background
      aiAnalysisService
        .analyzeApplication(application.id)
        .catch((error) => {
          console.error(
            "AI Analysis Error:",
            error
          );
        });

    const candidateName =
      `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email;

    /* Tell the company, in-app.
     *
     * Every member, not only whoever published the offer: on a shared account
     * any of them can open the application and move it forward, and a bell
     * that only rings for one person makes the others wait on them.
     *
     * Fire-and-forget for the same reason as the email below: the application
     * is saved, and a notification failure must not surface as a failed
     * application. Falls back to the posting recruiter if the company has no
     * members, which should not happen but must not mean silence.
     */
    companyMemberUserIds(job.companyId)
      .then((userIds) =>
        notifyNewApplication({
          recruiterUserIds: userIds.length
            ? userIds
            : job.recruiter?.userId
              ? [job.recruiter.userId]
              : [],
          candidateName,
          jobTitle: job.title,
        })
      )
      .catch((error) => console.error("New application notification failed:", error));

    /* Who gets told, by e-mail.
     *
     * The candidate gets their receipt, and the recruiter gets told somebody
     * applied. The recruiter used to be told in-app only, which nobody sees
     * unless they happen to open the dashboard — so an offer could collect
     * applications for a week in silence.
     *
     * Only the recruiter who posted the offer. A company can have several
     * members, but `Job.recruiterId` names the one who owns this offer and
     * the applications are filed against them; mailing every colleague would
     * be a decision about who answers for an offer, and that is not this
     * handler's to make.
     *
     * Skipped for an account that can no longer sign in, since the mail would
     * point at a dashboard they cannot open. */
    const recruiterUser = job.recruiter?.user;
    const recruiterReachable =
      !!recruiterUser?.email &&
      recruiterUser.status !== "SUSPENDED" &&
      recruiterUser.status !== "DELETED" &&
      !recruiterUser.deletedAt;

    /* Both sends share one bounded wait.
     *
     * Awaited through deliverEmail rather than fired off: on Vercel the
     * function is frozen once the response is written, so an unawaited send
     * never completes. Run together rather than one after the other, so
     * adding the recruiter's mail does not double how long the candidate
     * waits for their own request to come back. sendEmail reports a failure
     * by returning false rather than throwing, so one failing send does not
     * abandon the other, and deliverEmail swallows whatever is left — a mail
     * problem cannot turn a saved application into an error the candidate
     * would retry. */
    await deliverEmail("Application e-mails", () =>
      Promise.all([
        sendApplicationSentEmail(user.email, {
          firstName: user.firstName,
          jobTitle: job.title,
          company: job.company?.name ?? "l'entreprise",
          city: job.location,
          appliedAt: application.appliedAt,
        }),
        recruiterReachable
          ? sendNewApplicationEmail(recruiterUser!.email, {
              recruiterFirstName: recruiterUser!.firstName,
              candidateName,
              jobTitle: job.title,
              company: job.company?.name ?? null,
              city: job.location,
              coverLetter,
              appliedAt: application.appliedAt,
            })
          : Promise.resolve(false),
      ])
    );

    res.status(201).json({
      status: "success",
      data: { application },
    });
  } catch (err) {
    next(err);
  }
};

export const getMyApplications = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      include: { candidateProfile: true },
    });

    if (!user?.candidateProfile) {
      return next(new AppError("Candidate profile not found", 404));
    }

    const applications = await prisma.application.findMany({
      where: { candidateId: user.candidateProfile.id },
      // Selected rather than `recruiter: true`: the candidate needs the
      // company's name and location to recognise what they applied to, and the
      // recruiter's own profile row is neither useful to them nor theirs to
      // see.
      include: {
        job: {
          select: {
            id: true,
            title: true,
            location: true,
            wilaya: true,
            type: true,
            company: { select: { name: true, logo: { select: { url: true } } } },
          },
        },
      },
      orderBy: { appliedAt: 'desc' },
    });

    res.status(200).json({
      status: "success",
      results: applications.length,
      data: { applications },
    });
  } catch (err) {
    next(err);
  }
};

export const getJobApplications = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { jobId } = req.params;

    const job = await prisma.job.findUnique({
      where: { id: jobId },
      include: { recruiter: true },
    });

    if (!job) return next(new AppError("Job not found", 404));

    /* Any member of the company that published the offer, not only the
     * recruiter whose name is on it. Candidates apply to the company. */
    const teamIds = await recruiterTeamIds(req.user!.id);

    if (!teamIds.includes(job.recruiterId) && req.user!.role !== 'ADMIN') {
      return next(new AppError("Unauthorized", 403));
    }

    const applications = await prisma.application.findMany({
      where: { jobId },
      include: {
        candidate: {
          include: {
            // Selected explicitly rather than `user: true`, which returned the
            // whole User row — including the bcrypt password hash — to every
            // recruiter who opened a job's applicants. avatarUrl is also
            // resolved here; the client was reading a field that never existed.
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
                avatar: { select: { url: true } },
              },
            },
          },
        },
        cv: true,
        aianalysis: true,
      },
      orderBy: { appliedAt: 'desc' },
    });

    /* Quiz answers and oral presentations are Corporate features.
     *
     * They were attached to every applicant for every recruiter, whatever
     * the plan — so a FREE account could read the assessment it does not pay
     * for simply by opening an offer's applicants, while /quiz/recruiter and
     * the oral presentation routes refused the same data at the front door.
     * The padlocks in the dashboard were drawn over a response that already
     * contained the answer.
     *
     * Resolved from the company, never from anything the caller sent; an
     * administrator is let through as everywhere else.
     */
    const plan =
      req.user!.role === "ADMIN" ? "CORPORATE" : await getRecruiterPlan(req.user!.id);
    const corporate = plan === "CORPORATE";

    // Quiz + oral presentation are candidate-level (not application-level),
    // so fetch them per unique candidate and attach.
    const candidateIds = [...new Set(applications.map((a) => a.candidateId))];
    const candidateUserIds = [
      ...new Set(applications.map((a) => a.candidate.userId)),
    ];

    const [quizzes, presentations] = corporate
      ? await Promise.all([
          prisma.quiz.findMany({
            where: { candidateId: { in: candidateUserIds } },
            include: { attempt: true },
          }),
          prisma.oralPresentation.findMany({
            where: { candidateId: { in: candidateIds } },
            include: { video: true },
          }),
        ])
      : // Not fetched at all rather than fetched and stripped: the cheapest
        // way to not leak something is to not have it.
        [[], []];

    const quizByUserId = new Map(quizzes.map((q) => [q.candidateId, q]));
    const presentationByCandidateId = new Map(
      presentations.map((p) => [p.candidateId, p])
    );

    const enriched = applications.map((application) => ({
      ...application,
      candidate: {
        ...application.candidate,
        user: {
          ...application.candidate.user,
          avatarUrl: application.candidate.user.avatar?.url ?? null,
        },
      },
      quiz: quizByUserId.get(application.candidate.userId) ?? null,
      oralPresentation:
        presentationByCandidateId.get(application.candidateId) ?? null,
    }));

    res.status(200).json({
      status: "success",
      results: enriched.length,
      data: { applications: enriched },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * The statuses a recruiter may set, and nothing else.
 *
 * `status` came straight off the request body into prisma.update, so a typo
 * surfaced as a Prisma exception and a 500. Checked against the enum here so
 * a bad value is a 400 that names what went wrong.
 */
const SETTABLE_STATUSES = [
  "PENDING",
  "REVIEWING",
  "SHORTLISTED",
  "INTERVIEW",
  "ACCEPTED",
  "HIRED",
  "REJECTED",
] as const satisfies readonly ApplicationStatus[];

/** The two decisions the candidate is written to about. */
const DECISION_STATUSES: ApplicationStatus[] = ["ACCEPTED", "REJECTED"];

export const updateApplicationStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { status, rejectionReason, interview } = req.body;

    if (!SETTABLE_STATUSES.includes(status)) {
      return next(
        new AppError(
          `status must be one of: ${SETTABLE_STATUSES.join(", ")}`,
          400
        )
      );
    }

    /* Accepting a candidate books the interview, so the time comes with the
     * decision rather than after it.
     *
     * Required, not optional: the acceptance e-mail tells the candidate when
     * to turn up, and an acceptance with no time produces a message that
     * raises a question instead of answering it. Validated here, before the
     * row is read, so a bad time costs nothing and says what was wrong.
     */
    let slot: ReturnType<typeof parseInterviewSlot> | null = null;

    if (status === "ACCEPTED") {
      try {
        slot = parseInterviewSlot(interview);
      } catch (err) {
        if (err instanceof InterviewSlotError) {
          return next(new AppError(err.message, 400));
        }
        throw err;
      }
    }

    const application = await prisma.application.findUnique({
      where: { id },
      include: {
        job: {
          include: {
            /* The publishing recruiter's account address, for Reply-To on the
             * decision mail. A candidate who answers "thank you, when do I
             * start?" should reach the employer, not a job board inbox that
             * cannot answer them. */
            recruiter: { include: { user: { select: { email: true } } } },
            company: { select: { name: true } },
          },
        },
        /* The candidate's own address and name, to write to them. Selected
         * rather than the whole User row: this handler has no business with
         * the password hash, and `user: true` would fetch it. */
        /* The interview already in the diary, to tell a reschedule from a
         * second click on the same button. */
        interviews: {
          where: { status: "SCHEDULED" },
          orderBy: { scheduledAt: "desc" },
          take: 1,
        },
        candidate: {
          select: {
            userId: true,
            user: {
              select: {
                email: true,
                firstName: true,
                status: true,
                deletedAt: true,
              },
            },
          },
        },
      },
    });

    if (!application) return next(new AppError("Application not found", 404));

    // Shared across the company: a colleague should be able to move a
    // candidate forward without waiting for whoever posted the offer.
    //
    // This is also what stops one company deciding another's applications —
    // the id in the URL is the only thing the caller controls, and an
    // application belonging to someone else fails here.
    const teamIds = await recruiterTeamIds(req.user!.id);

    if (!teamIds.includes(application.job.recruiterId) && req.user!.role !== 'ADMIN') {
      return next(new AppError("Unauthorized", 403));
    }

    /* Is this decision new?
     *
     * Read before the write, from the row as it stands. A recruiter who
     * clicks Refuser twice, or who sets a status back and forth, must not
     * send the same news to the candidate again — so what has already been
     * written about is what decides, not whether the status is changing.
     *
     * `decisionEmailFor` records the decision rather than a timestamp for
     * exactly this reason: accept → reject is two pieces of news and gets two
     * e-mails, where reject → reject is one and gets one.
     */
    const isDecision = DECISION_STATUSES.includes(status);
    const alreadyTold = application.decisionEmailFor === status;

    /* A moved interview is news of its own.
     *
     * Without this, a recruiter who accepts and then changes the time leaves
     * the candidate holding the first date — the duplicate guard would see
     * "already told about ACCEPTED" and stay quiet, and the person would
     * arrive on the wrong morning. Only an actual change re-notifies, so
     * clicking the same button twice still sends one e-mail.
     */
    const bookedInterview = application.interviews[0] ?? null;

    const interviewMoved = Boolean(
      slot &&
        bookedInterview &&
        bookedInterview.scheduledAt.getTime() !== slot.scheduledAt.getTime()
    );

    const shouldNotify = isDecision && (!alreadyTold || interviewMoved);

    /* The reason the employer gives, kept internal.
     *
     * Only recorded alongside a rejection, and never sent: see the note on
     * sendApplicationRejectedEmail. Cleared when the candidate is accepted,
     * so a reason left over from an earlier refusal does not sit on an
     * application that was then retained.
     */
    const reason =
      typeof rejectionReason === "string" ? rejectionReason.trim().slice(0, 2000) : undefined;

    /* One transaction for the decision itself.
     *
     * The status, the reason and the fact that a notification is now owed
     * are one fact about this application, and a crash between them would
     * leave a candidate either rejected with no record of why or told twice.
     * `decisionEmailFor` is claimed here, before the send — so two recruiters
     * clicking at the same moment produce one e-mail, because the second
     * transaction sees the first's claim.
     */
    const updatedApplication = await prisma.$transaction(async (tx) => {
      const updated = await tx.application.update({
        where: { id },
        data: {
          status,
          ...(status === "REJECTED" && reason !== undefined
            ? { rejectionReason: reason || null }
            : {}),
          ...(status === "ACCEPTED" ? { rejectionReason: null } : {}),
          ...(shouldNotify
            ? {
                decisionEmailFor: status,
                // Cleared, not set: the send has not happened yet. Left as
                // null, a row says "owed, outcome unknown", which is what it
                // is until the lines below write the answer.
                decisionEmailStatus: null,
                decisionEmailAt: null,
                decisionEmailError: null,
              }
            : {}),
        },
      });

      /* The interview belongs to the decision, so it is written with it.
       *
       * Replaced rather than appended: this application has one interview in
       * the diary at a time, and a recruiter who changes the time means to
       * move it, not to book a second one. A COMPLETED or CANCELLED
       * interview is left alone — that is history, not a plan. */
      if (status === "ACCEPTED" && slot) {
        await tx.interview.deleteMany({
          where: { applicationId: id, status: "SCHEDULED" },
        });

        await tx.interview.create({
          data: {
            applicationId: id,
            scheduledAt: slot.scheduledAt,
            durationMinutes: slot.durationMinutes,
            meetingUrl: slot.meetingUrl,
            notes: slot.notes,
            status: "SCHEDULED",
          },
        });
      }

      return updated;
    });

    // Only on an actual change: re-saving the same status should not notify
    // the candidate again, and a recruiter clicking through a list can easily
    // set a status to what it already was.
    if (application.status !== updatedApplication.status) {
      notifyApplicationStatus({
        candidateUserId: application.candidate.userId,
        status: updatedApplication.status,
        jobTitle: application.job.title,
        company: application.job.company?.name ?? "L'entreprise",
      });
    }

    /* Now the e-mail, and only now.
     *
     * After the transaction, never inside it: a mail server that takes four
     * seconds would otherwise hold a write lock on the row for four seconds,
     * and a send that succeeded while the transaction later rolled back would
     * have told the candidate something the database then denied.
     *
     * The decision stands whatever happens here. A failure is recorded on the
     * application and nothing is thrown — refusing the recruiter's request
     * because a mail server was down would lose the decision they just made,
     * which is the thing worth keeping.
     */
    const candidateUser = application.candidate.user;
    const reachable =
      !!candidateUser?.email &&
      candidateUser.status !== "SUSPENDED" &&
      candidateUser.status !== "DELETED" &&
      !candidateUser.deletedAt;

    if (shouldNotify && reachable) {
      const details = {
        firstName: candidateUser!.firstName,
        jobTitle: application.job.title,
        company: application.job.company?.name ?? "l'entreprise",
        /* The message goes out as "<Company> via Dar L'Emploi" and replies
         * land here. The From address stays the platform's because this
         * server can only pass SPF and DKIM for its own domain; see
         * ApplicationDecisionDetails.replyTo. */
        replyTo: application.job.recruiter?.user?.email ?? null,
        // Only on an acceptance; a refusal has no interview to announce.
        interview: slot,
      };

      let sent = false;
      let failure: string | null = null;

      await deliverEmail(`Application ${status.toLowerCase()}`, async () => {
        try {
          sent =
            status === "ACCEPTED"
              ? await sendApplicationAcceptedEmail(candidateUser!.email, details)
              : await sendApplicationRejectedEmail(candidateUser!.email, details);

          // sendEmail reports a refusal by returning false rather than
          // throwing, so "no exception" is not the same as "delivered".
          if (!sent) failure = "The mail provider did not accept the message.";
        } catch (err) {
          failure = err instanceof Error ? err.message : String(err);
        }
      });

      /* What actually happened, on the row, for support to read.
       *
       * deliverEmail swallows its own timeout, so neither branch above runs
       * when the send simply never came back — which is why `sent` starting
       * false matters: an unanswered send records as FAILED rather than as a
       * success nobody checked.
       */
      await prisma.application
        .update({
          where: { id },
          data: {
            decisionEmailStatus: sent ? "SENT" : "FAILED",
            decisionEmailAt: new Date(),
            decisionEmailError: sent ? null : (failure ?? "Timed out."),
          },
        })
        .catch((err) =>
          console.error("Could not record the decision e-mail result:", err)
        );

      if (!sent) {
        /* Reported to the recruiter, without failing their request.
         *
         * They asked to accept or reject somebody; that happened. But if the
         * candidate was not written to, the recruiter is the only person who
         * can follow up, and a silent success would stop them knowing. */
        return res.status(200).json({
          status: "success",
          data: { application: updatedApplication },
          emailDelivered: false,
          message:
            "La décision est enregistrée, mais l'e-mail au candidat n'a pas pu être envoyé.",
        });
      }
    }

    res.status(200).json({
      status: "success",
      data: { application: updatedApplication },
      // Present on every decision so the dashboard can tell "sent" from
      // "nothing to send" without guessing from the status.
      ...(isDecision
        ? { emailDelivered: shouldNotify && reachable, alreadyNotified: alreadyTold }
        : {}),
    });
  } catch (err) {
    next(err);
  }
};

/**
 * The recruiter's CV directory, searched and paged on the server.
 *
 * Replaces the browser fetching every offer and then its applicants one
 * request at a time. The route is gated on the Corporate plan by middleware;
 * this only resolves which recruiter is asking, because the directory is
 * scoped to their own applicants and a client-supplied recruiter id would be
 * every recruiter's applicants.
 */
export const getCvDirectory = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const me = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { role: true, recruiterProfile: { select: { id: true } } },
    });

    if (!me?.recruiterProfile) {
      // An administrator has no recruiter profile and therefore no applicants
      // of their own. Answering with somebody else's would be worse than
      // saying so.
      return next(
        new AppError(
          me?.role === "ADMIN"
            ? "Le répertoire CV est propre à un compte recruteur."
            : "Profil recruteur introuvable.",
          403
        )
      );
    }

    const num = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };
    const str = (v: unknown) =>
      typeof v === "string" && v.trim() ? v.trim() : undefined;

    const result = await searchCvDirectory({
      // The whole company's applicants: a colleague's candidates belong in
      // the directory the company pays for.
      recruiterProfileIds: await recruiterTeamIds(req.user!.id),
      q: str(req.query.q),
      jobId: str(req.query.jobId),
      wilaya: str(req.query.wilaya),
      minExperience: num(req.query.minExperience),
      minScore: num(req.query.minScore),
      // Only "true" turns a filter on, so ?hasCv=maybe does not silently
      // become "candidates without a CV".
      hasCv: req.query.hasCv === "true" ? true : undefined,
      availableNow: req.query.availableNow === "true" ? true : undefined,
      preselectedOnly: req.query.preselectedOnly === "true" ? true : undefined,
      page: num(req.query.page),
      perPage: num(req.query.perPage),
    });

    res.status(200).json({
      status: "success",
      results: result.candidates.length,
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Recruiter: every interview this company has in the diary.
 *
 * Company-wide, not per-recruiter: a colleague covering for whoever booked
 * it still needs to know the office has someone coming in on Tuesday. The
 * scoping goes through recruiterTeamIds for that reason, which is also what
 * keeps one company out of another's calendar — nothing in the request says
 * whose interviews to return.
 *
 * Past interviews are included. A calendar that forgets yesterday is no use
 * for "who did we see last week", and there are not enough of these for the
 * volume to matter.
 */
export const getRecruiterInterviews = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const teamIds = await recruiterTeamIds(req.user!.id);

    const interviews = await prisma.interview.findMany({
      where: {
        application: {
          recruiterId: req.user!.role === "ADMIN" ? undefined : { in: teamIds },
        },
      },
      /* Selected, not included. The candidate's name and the offer's title
       * are what a calendar shows; the password hash that `user: true` would
       * bring along is not. */
      select: {
        id: true,
        scheduledAt: true,
        durationMinutes: true,
        meetingUrl: true,
        notes: true,
        status: true,
        createdAt: true,
        application: {
          select: {
            id: true,
            status: true,
            job: { select: { id: true, title: true } },
            candidate: {
              select: {
                id: true,
                user: {
                  select: { firstName: true, lastName: true, email: true },
                },
              },
            },
          },
        },
      },
      orderBy: { scheduledAt: "asc" },
    });

    res.status(200).json({ status: "success", data: { interviews } });
  } catch (err) {
    next(err);
  }
};
