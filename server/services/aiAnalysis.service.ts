import prisma from "../utils/prisma";
import { AppError } from "../middleware/error.middleware";
import { recruiterTeamIds } from "../utils/companyScope";

import candidateScoreService from "./candidateScore.service";
import preselectionService from "./preselection.service";

import { AIAnalysisStatus } from "@prisma/client";

import { askAI } from "./ai/openai.provider";
import { buildPrompt } from "./ai/prompt.builder";
import { parseAnalysis } from "./ai/analysis.parser";
import cvExtractionService from "./cvExtraction.service";

class AIAnalysisService {

  // ============================================================
  // Build Prompt
  // ============================================================

  private createPrompt(job: any, cvText: string) {
    const skills: { required: boolean; skill: { name: string } }[] =
      job.skills ?? [];

    return buildPrompt({
      jobTitle: job.title,
      jobDescription: job.description,
      jobRequirements: {
        requiredSkills: skills.filter((s) => s.required).map((s) => s.skill.name),
        optionalSkills: skills.filter((s) => !s.required).map((s) => s.skill.name),
        experienceLevel: job.experienceLevel,
        contractType: job.type,
        location: [job.wilaya, job.location].filter(Boolean).join(", ") || null,
      },
      cvText,
    });
  }

  // ============================================================
  // Save / Update Analysis
  // ============================================================

  private async saveAnalysis(
    applicationId: string,
    candidateId: string,
    analysis: any
  ) {

    const existing =
      await prisma.aIAnalysis.findUnique({
        where: {
          applicationId,
        },
      });

    const data = {

      candidateId,

      status: AIAnalysisStatus.COMPLETED,

      /* Null is stored as null, not flattened to 0.
       *
       * These columns are nullable and the difference matters on screen: 0
       * says "measured, nothing matches", null says "the offer gave nothing
       * to measure against". Writing 0 for both is what made every axis of a
       * thin offer read as a flat failure. */
      overallScore:
        analysis.overallScore ?? 0,

      skillsScore:
        analysis.skillsScore ?? null,

      experienceScore:
        analysis.experienceScore ?? null,

      educationScore:
        analysis.educationScore ?? null,

      languageScore:
        analysis.languageScore ?? null,

      extractedSkills:
        analysis.extractedSkills ?? [],

      extractedLanguages:
        analysis.extractedLanguages ?? [],

      strengths:
        analysis.strengths ?? [],

      weaknesses:
        analysis.weaknesses ?? [],

      recommendations:
        analysis.recommendations ?? [],

      processedAt: new Date(),

    };

    if (existing) {

      return prisma.aIAnalysis.update({

        where: {
          applicationId,
        },

        data,

      });

    }

    return prisma.aIAnalysis.create({

      data: {

        applicationId,

        ...data,

      },

    });

  }

  // ============================================================
  // Update Application AI Score
  // ============================================================

  private async updateApplicationScore(
    applicationId: string,
    score: number
  ) {

    return prisma.application.update({

      where: {
        id: applicationId,
      },

      data: {

        aiScore: score,

      },

    });

  }

  // ============================================================
  // Read Application
  // ============================================================

  private async getApplication(
    applicationId: string
  ) {

    const application =
      await prisma.application.findUnique({

        where: {
          id: applicationId,
        },

        include: {

          candidate: true,

          job: {
            include: {
              skills: { include: { skill: true } },
            },
          },

          cv: true,

          aianalysis: true,

        },

      });

    if (!application) {

      throw new AppError(
        "Application not found.",
        404
      );

    }

    if (!application.cv) {

      throw new AppError(
        "Candidate CV not found.",
        404
      );

    }

    return application;

  }
    // ============================================================
  // Analyze Application
  // ============================================================

  async analyzeApplication(
    applicationId: string
  ) {

    // ---------------------------------------
    // Load application
    // ---------------------------------------

    const application =
      await this.getApplication(
        applicationId
      );

    // ---------------------------------------
    // Mark as processing
    // ---------------------------------------

    if (application.aianalysis) {

      await prisma.aIAnalysis.update({

        where: {
          applicationId,
        },

        data: {
          status:
            AIAnalysisStatus.PROCESSING,
        },

      });

    } else {

      await prisma.aIAnalysis.create({

        data: {

          applicationId,

          candidateId:
            application.candidateId,

          status:
            AIAnalysisStatus.PROCESSING,

        },

      });

    }

    try {

      // ---------------------------------------
      // Extract CV text
      // ---------------------------------------

      // Guarded rather than asserted: an application can legitimately have
      // no CV attached (the candidate had not uploaded one when they applied),
      // and the non-null assertion turned that into a TypeError.
      if (!application.cv) {
        throw new AppError(
          "This application has no CV attached, so it cannot be analysed.",
          400
        );
      }

      const cvText =
        await cvExtractionService.extractTextFromAsset(
            application.cv
        );

      // ---------------------------------------
      // Build prompt
      // ---------------------------------------

      const prompt =
        this.createPrompt(
          application.job,
          cvText
        );

      // ---------------------------------------
      // Ask Gemini
      // ---------------------------------------

      const aiResponse =
        await askAI(prompt, { json: true });

      // ---------------------------------------
      // Parse JSON
      // ---------------------------------------

      const analysis =
        parseAnalysis(aiResponse);

      // ---------------------------------------
      // Save AI Analysis
      // ---------------------------------------

      const savedAnalysis =
        await this.saveAnalysis(

          applicationId,

          application.candidateId,

          analysis

        );

      // ---------------------------------------
      // Update application AI score
      // ---------------------------------------

      await this.updateApplicationScore(

        applicationId,

        analysis.overallScore

      );

      // ---------------------------------------
      // Update Candidate Score
      // ---------------------------------------

      await candidateScoreService
        .createOrUpdateScore(
          applicationId
        );

      // ---------------------------------------
      // Update Preselection
      // ---------------------------------------

      await preselectionService
        .createOrUpdatePreselection(
          applicationId
        );

      // ---------------------------------------
      // Return result
      // ---------------------------------------

      return savedAnalysis;

    } catch (error) {

      await prisma.aIAnalysis.update({

        where: {
          applicationId,
        },

        data: {
          status:
            AIAnalysisStatus.FAILED,
        },

      });

      throw error;

    }

  }
    // ============================================================
  // Get One Analysis
  // ============================================================

  async getAnalysis(
    applicationId: string
  ) {

    const analysis =
      await prisma.aIAnalysis.findUnique({

        where: {
          applicationId,
        },

        include: {

          application: {

            include: {

              candidate: {
                include: {
                  user: true,
                },
              },

              job: true,

            },

          },

        },

      });

    if (!analysis) {

      throw new AppError(
        "AI analysis not found.",
        404
      );

    }

    return analysis;

  }

  // ============================================================
  // Recruiter Dashboard
  // ============================================================

  async getRecruiterAnalyses(
    recruiterUserId: string,
    page = 1,
    limit = 10
  ) {

    const recruiter =
      await prisma.user.findUnique({

        where: {
          id: recruiterUserId,
        },

        include: {
          recruiterProfile: true,
        },

      });

    if (!recruiter?.recruiterProfile) {

      throw new AppError(
        "Recruiter profile not found.",
        404
      );

    }

    /* Every recruiter on this company account.
     *
     * An analysis is scored against an offer the company published, so it
     * belongs to the company. An invited colleague has their own
     * RecruiterProfile, and scoping to that alone showed them an empty
     * filtrage IA on an account with hundreds of scored candidates. */
    const teamIds = await recruiterTeamIds(recruiterUserId);

    const skip = (page - 1) * limit;

    const [items, total] =
      await prisma.$transaction([

        prisma.aIAnalysis.findMany({

          where: {

            status: AIAnalysisStatus.COMPLETED,

            application: {

              recruiterId: { in: teamIds },

            },

          },

          include: {

            application: {

              include: {

                candidate: {
                  include: {
                    user: true,
                  },
                },

                job: true,

              },

            },

          },

          orderBy: {

            overallScore: "desc",

          },

          skip,

          take: limit,

        }),

        prisma.aIAnalysis.count({

          where: {

            status: AIAnalysisStatus.COMPLETED,

            application: {

              recruiterId: { in: teamIds },

            },

          },

        }),

      ]);

    const pendingCount =
      await prisma.application.count({
        where: this.needsAnalysisWhere(teamIds),
      });

    const thinOffers =
      await this.findThinOffers(teamIds);

    return {

      items,

      pendingCount,

      thinOffers,

      pagination: {

        total,

        page,

        limit,

        pages:
          Math.ceil(total / limit),

      },

    };

  }

  // ============================================================
  // Offers the AI has little to work with
  // ============================================================

  /**
   * Offers that cannot produce a meaningful match score.
   *
   * The model is asked how well a CV fits an offer. When the offer declares
   * no skills and carries a one-line description, there is almost nothing to
   * compare against, and every candidate comes back low — which reads to the
   * recruiter as a broken percentage rather than as a thin advert.
   *
   * Returned so the screen can say so. Scoring already treats an unstated
   * requirement as "not asked" rather than as a failure, but no amount of
   * careful scoring invents detail the offer never gave.
   */
  private async findThinOffers(recruiterProfileIds: string[]) {

    /* Short enough that it cannot describe a role. The three live offers sat
     * at 48-61 characters — a title restated, not a description. */
    const MIN_DESCRIPTION = 200;

    const jobs =
      await prisma.job.findMany({
        where: {
          recruiterId: { in: recruiterProfileIds },
          status: "PUBLISHED",
          // Only offers somebody actually applied to: an advert with no
          // candidates has no score to explain yet.
          applications: { some: {} },
        },
        select: {
          id: true,
          title: true,
          description: true,
          _count: { select: { skills: true } },
        },
      });

    return jobs
      .map((job) => {
        const reasons: string[] = [];
        if (job._count.skills === 0) reasons.push("no-skills");
        if ((job.description ?? "").trim().length < MIN_DESCRIPTION) {
          reasons.push("short-description");
        }
        return { id: job.id, title: job.title, reasons };
      })
      .filter((job) => job.reasons.length > 0);

  }

  // ============================================================
  // Recruiter Statistics
  // ============================================================

  async getStatistics(
    recruiterUserId: string
  ) {

    const recruiter =
      await prisma.user.findUnique({

        where: {
          id: recruiterUserId,
        },

        include: {
          recruiterProfile: true,
        },

      });

    if (!recruiter?.recruiterProfile) {

      throw new AppError(
        "Recruiter profile not found.",
        404
      );

    }

    /* Every recruiter on this company account.
     *
     * An analysis is scored against an offer the company published, so it
     * belongs to the company. An invited colleague has their own
     * RecruiterProfile, and scoping to that alone showed them an empty
     * filtrage IA on an account with hundreds of scored candidates. */
    const teamIds = await recruiterTeamIds(recruiterUserId);

    const [

      total,

      average,

      highest,

      lowest,

    ] =
      await prisma.$transaction([

        prisma.aIAnalysis.count({

          where: {

            application: {

              recruiterId: { in: teamIds },

            },

          },

        }),

        prisma.aIAnalysis.aggregate({

          where: {

            application: {

              recruiterId: { in: teamIds },

            },

          },

          _avg: {

            overallScore: true,

          },

        }),

        prisma.aIAnalysis.findFirst({

          where: {

            application: {

              recruiterId: { in: teamIds },

            },

          },

          orderBy: {

            overallScore: "desc",

          },

        }),

        prisma.aIAnalysis.findFirst({

          where: {

            application: {

              recruiterId: { in: teamIds },

            },

          },

          orderBy: {

            overallScore: "asc",

          },

        }),

      ]);

    return {

      totalAnalyses: total,

      averageScore:
        average._avg.overallScore ?? 0,

      highestAnalysis: highest,

      lowestAnalysis: lowest,

    };

  }

  // ============================================================
  // Applications that still need a (valid) analysis
  // ============================================================

  /**
   * Applications of this recruiter with a CV but no usable score.
   *
   * Three situations leave a candidate without a percentage:
   *  - no analysis row at all. The analysis is started in the background when
   *    the candidate applies, but a serverless function is frozen as soon as
   *    it has answered, so that background work often never finishes;
   *  - a PENDING row, or a PROCESSING one that has not moved for minutes
   *    (the function was killed half way);
   *  - a COMPLETED row whose scores are all 0 — what the old prompt/parser
   *    mismatch saved for every candidate. A genuine analysis never scores
   *    every axis at exactly 0, so these are safe to redo.
   *
   * FAILED rows are only included when explicitly asked for, otherwise a CV
   * that can never be read (a legacy .doc, say) would be retried forever.
   */
  private needsAnalysisWhere(
    recruiterProfileIds: string[],
    retryFailed = false
  ) {

    const staleBefore =
      new Date(Date.now() - 3 * 60 * 1000);

    const states: any[] = [

      { aianalysis: { is: null } },

      { aianalysis: { is: { status: AIAnalysisStatus.PENDING } } },

      {
        aianalysis: {
          is: {
            status: AIAnalysisStatus.PROCESSING,
            updatedAt: { lt: staleBefore },
          },
        },
      },

      {
        aianalysis: {
          is: {
            status: AIAnalysisStatus.COMPLETED,
            OR: [
              { overallScore: null },
              {
                overallScore: 0,
                skillsScore: { in: [0] },
                experienceScore: { in: [0] },
                educationScore: { in: [0] },
              },
            ],
          },
        },
      },

    ];

    if (retryFailed) {
      states.push({
        aianalysis: { is: { status: AIAnalysisStatus.FAILED } },
      });
    }

    return {
      recruiterId: { in: recruiterProfileIds },
      cvId: { not: null },
      OR: states,
    } as const;

  }

  /**
   * Analyses a small batch of the recruiter's unscored applications.
   *
   * Bounded on purpose: each call to the model takes 10-20s and the whole
   * request has to fit in the platform's 60s ceiling, so the client calls this
   * repeatedly until `remaining` reaches 0.
   */
  async analyzePending(
    recruiterUserId: string,
    options: { batchSize?: number; retryFailed?: boolean } = {}
  ) {

    const { batchSize = 3, retryFailed = false } = options;

    const recruiter =
      await prisma.user.findUnique({
        where: { id: recruiterUserId },
        include: { recruiterProfile: true },
      });

    if (!recruiter?.recruiterProfile) {
      throw new AppError("Recruiter profile not found.", 404);
    }

    /* Every recruiter on this company account.
     *
     * An analysis is scored against an offer the company published, so it
     * belongs to the company. An invited colleague has their own
     * RecruiterProfile, and scoping to that alone showed them an empty
     * filtrage IA on an account with hundreds of scored candidates. */
    const teamIds = await recruiterTeamIds(recruiterUserId);

    const where =
      this.needsAnalysisWhere(teamIds, retryFailed);

    const batch =
      await prisma.application.findMany({
        where,
        select: { id: true },
        orderBy: { appliedAt: "desc" },
        take: batchSize,
      });

    const results = await Promise.allSettled(
      batch.map((a) => this.analyzeApplication(a.id))
    );

    const succeeded =
      results.filter((r) => r.status === "fulfilled").length;

    results.forEach((r, i) => {
      if (r.status === "rejected") {
        console.error(
          `AI analysis failed for application ${batch[i].id}:`,
          r.reason
        );
      }
    });

    const remaining =
      await prisma.application.count({
        where: this.needsAnalysisWhere(teamIds),
      });

    return {
      processed: batch.length,
      succeeded,
      failed: batch.length - succeeded,
      remaining,
    };

  }

  // ============================================================
  // Recalculate
  // ============================================================

  async recalculate(
    applicationId: string
  ) {

    return this.analyzeApplication(
      applicationId
    );

  }

  // ============================================================
  // Delete Analysis
  // ============================================================

  async deleteAnalysis(
    applicationId: string
  ) {

    const analysis =
      await prisma.aIAnalysis.findUnique({

        where: {
          applicationId,
        },

      });

    if (!analysis) {

      throw new AppError(
        "AI analysis not found.",
        404
      );

    }

    await prisma.aIAnalysis.delete({

      where: {
        applicationId,
      },

    });

    return {

      success: true,

      message:
        "AI analysis deleted successfully.",

    };

  }

}
export default new AIAnalysisService();
