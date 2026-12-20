import api from "./api";

export interface QuizQuestion {
  id: string;
  order: number;
  question: string;
  skill?: string | null;
  difficulty: "EASY" | "MEDIUM" | "HARD";
}

export interface QuizAnswer {
  id: string;
  questionId: string;
  answer: string;
  aiScore?: number | null;
  aiFeedback?: string | null;
  question?: QuizQuestion;
}

export interface QuizAttempt {
  id: string;
  quizId: string;
  aiScore?: number | null;
  recruiterScore?: number | null;
  feedback?: string | null;
  submittedAt?: string | null;
  answers: QuizAnswer[];
}

export interface Quiz {
  id: string;
  status: "PENDING" | "GENERATED" | "IN_PROGRESS" | "SUBMITTED" | "REVIEWED";
  generatedAt: string;
  submittedAt?: string | null;
  questions: QuizQuestion[];
  attempt?: QuizAttempt | null;
}

/**
 * One candidate's attempt, as the recruiter's Résultats Quiz screen sees it.
 *
 * Corporate only, and enforced on the server: /quiz/recruiter sits behind
 * requireRecruiterTier("CORPORATE") and is scoped to candidates who applied
 * to this company's own offers, so neither the plan nor the ownership rule
 * is anything this file can relax.
 */
export interface RecruiterQuizAttempt {
  id: string;
  aiScore?: number | null;
  recruiterScore?: number | null;
  submittedAt?: string | null;
  createdAt: string;
  answers: { id: string; questionId: string; answer: string; aiScore?: number | null }[];
  quiz?: {
    status: Quiz["status"];
    generatedAt: string;
    submittedAt?: string | null;
    _count?: { questions: number };
  } | null;
  candidate: {
    id: string;
    firstName?: string | null;
    lastName?: string | null;
    email: string;
    candidateProfile?: {
      id: string;
      currentJobTitle?: string | null;
      city?: string | null;
      wilaya?: string | null;
    } | null;
  };
}

class QuizService {
  /**
   * Candidate: Get the quiz (generates it from the candidate's CV
   * on first call).
   */
  async getQuiz(): Promise<Quiz> {
    const response = await api.get("/quiz");
    return response.data.data.quiz;
  }

  /**
   * Candidate: Start/resume the quiz.
   */
  async startQuiz(): Promise<Quiz> {
    const response = await api.post("/quiz/start");
    return response.data.data.quiz;
  }

  /**
   * Candidate: Submit all answers.
   */
  async submitQuiz(
    answers: { questionId: string; answer: string }[]
  ): Promise<{ attempt: QuizAttempt; aiScore: number }> {
    const response = await api.post("/quiz/submit", { answers });
    return response.data.data;
  }

  /**
   * Candidate: Get own attempt/result.
   */
  async getMyAttempt(): Promise<QuizAttempt | null> {
    const response = await api.get("/quiz/attempt");
    return response.data.data.attempt;
  }

  /**
   * Candidate: Delete own attempt to retake the quiz.
   */
  async deleteAttempt(): Promise<void> {
    await api.delete("/quiz/attempt");
  }

  /**
   * Recruiter/Admin: View a specific attempt.
   */
  async getAttemptById(attemptId: string): Promise<QuizAttempt> {
    const response = await api.get(`/quiz/attempt/${attemptId}`);
    return response.data.data.attempt;
  }

  /**
   * Recruiter (Corporate): every attempt by a candidate who applied to one
   * of this company's offers.
   *
   * Paged on the server. The default page size of 10 was too small for a
   * screen that filters and sorts the whole list in the browser, so this
   * asks for a page big enough to be that list.
   */
  async getRecruiterAttempts(
    page = 1,
    limit = 100
  ): Promise<{ items: RecruiterQuizAttempt[]; pagination: { total: number; page: number; limit: number; pages: number } }> {
    const response = await api.get("/quiz/recruiter", { params: { page, limit } });
    return { items: response.data.items ?? [], pagination: response.data.pagination };
  }
}

export default new QuizService();
