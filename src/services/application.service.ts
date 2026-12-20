import api from "./api";

export type ApplicationStatus =
  | "PENDING"
  | "REVIEWING"
  | "SHORTLISTED"
  | "INTERVIEW"
  /** Retained, and the process continues. Not a hire; see the backend enum. */
  | "ACCEPTED"
  | "HIRED"
  | "REJECTED";

/**
 * What a status change answers with.
 *
 * More than the application, because accepting or rejecting also writes to
 * the candidate and that send can fail while the decision stands. The
 * dashboard needs to be able to say "saved, but the candidate was not
 * told" — which it cannot do from the application row alone.
 */
export interface StatusUpdateResult {
  application: ApplicationRecord;
  /** Undefined when the status sends nothing at all. */
  emailDelivered?: boolean;
  /** The server's explanation, when the send failed. */
  message?: string;
}

export interface ApplicationCandidate {
  id: string;
  city?: string | null;
  wilaya?: string | null;
  currentJobTitle?: string | null;
  yearsExperience?: number | null;
  skills?: string[];
  user: {
    id: string;
    firstName?: string | null;
    lastName?: string | null;
    email: string;
    phone?: string | null;
    avatarUrl?: string | null;
  };
}

/** The job an application points at, as returned to the candidate. */
export interface ApplicationJob {
  id: string;
  title: string;
  location?: string | null;
  wilaya?: string | null;
  type?: string | null;
  company?: { name: string; logo?: { url: string } | null } | null;
}

export interface ApplicationRecord {
  id: string;
  jobId: string;
  status: ApplicationStatus;
  appliedAt: string;
  isPreselected?: boolean;
  /** Present on the candidate's own list; absent from the recruiter's. */
  job?: ApplicationJob | null;

  aiScore?: number | null;
  quizScore?: number | null;
  oralPresentationScore?: number | null;

  candidate: ApplicationCandidate;
  cv?: { id: string; url: string } | null;
  aianalysis?: {
    overallScore?: number | null;
    strengths?: string[];
    weaknesses?: string[];
  } | null;
  quiz?: {
    status: string;
    attempt?: { aiScore?: number | null } | null;
  } | null;
  oralPresentation?: {
    id: string;
    status: string;
    video?: { url: string } | null;
  } | null;
}

class ApplicationService {
  /**
   * Candidate: Apply to a job (uses the CV already on the candidate's
   * profile — no per-application file upload).
   */
  async applyToJob(jobId: string, coverLetter?: string) {
    const response = await api.post("/applications", { jobId, coverLetter });
    return response.data.data.application;
  }

  /**
   * Candidate: Get own applications.
   */
  async getMyApplications(): Promise<ApplicationRecord[]> {
    const response = await api.get("/applications/my");
    return response.data.data.applications;
  }

  /**
   * Recruiter/Admin: Get applications for a specific job, enriched with
   * CV, AI analysis, quiz, and oral presentation data.
   */
  async getJobApplications(jobId: string): Promise<ApplicationRecord[]> {
    const response = await api.get(`/applications/job/${jobId}`);
    return response.data.data.applications;
  }

  /**
   * Recruiter/Admin: Update an application's status.
   */
  /**
   * Moves one application to a new status.
   *
   * ACCEPTED and REJECTED also write to the candidate. The server reports
   * whether that e-mail actually left, because the recruiter is the only
   * person who can follow up when it did not — so the result carries
   * `emailDelivered` alongside the application rather than the application
   * alone.
   *
   * `rejectionReason` is internal. It is stored on the application for the
   * company's own records and is deliberately absent from the candidate's
   * e-mail; see sendApplicationRejectedEmail.
   */
  async updateStatus(
    applicationId: string,
    status: ApplicationStatus,
    rejectionReason?: string
  ): Promise<StatusUpdateResult> {
    const response = await api.patch(`/applications/${applicationId}/status`, {
      status,
      ...(rejectionReason?.trim() ? { rejectionReason: rejectionReason.trim() } : {}),
    });

    return {
      application: response.data.data.application,
      // Absent on a status that sends nothing, which is not the same as a
      // failure — hence undefined rather than false.
      emailDelivered: response.data.emailDelivered,
      message: response.data.message,
    };
  }
}

export default new ApplicationService();
