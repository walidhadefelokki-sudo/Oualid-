import { AppError } from "../../middleware/error.middleware";

export interface AIAnalysisResult {
  overallScore: number;
  /**
   * Null means "no basis to judge this axis", not "scored zero".
   *
   * An offer that declares no skills gives the model nothing to measure a
   * skills match against. Saving that as 0 told the recruiter the candidate
   * had none of the required skills, which is a different — and false —
   * statement. The columns are nullable, so the distinction survives to the
   * screen, where a null renders as "—".
   */
  skillsScore: number | null;
  experienceScore: number | null;
  educationScore: number | null;
  languageScore: number | null;

  extractedSkills: string[];
  extractedLanguages: string[];

  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
}

/** Weights used only when the model omits overallScore but gives the parts. */
const OVERALL_WEIGHTS = {
  skillsScore: 0.4,
  experienceScore: 0.3,
  educationScore: 0.15,
  languageScore: 0.15,
} as const;

/** The first complete JSON object in the text, ignoring fences and chatter. */
function extractJson(response: string): any {
  const cleaned = response
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end <= start) throw new Error("No JSON object found");
    return JSON.parse(cleaned.slice(start, end + 1));
  }
}

/** A 0-100 integer, or null when the model gave nothing usable. */
function toScore(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "string" ? parseFloat(value.replace("%", "")) : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(100, Math.max(0, Math.round(n)));
}

const toList = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.map((v) => String(v).trim()).filter(Boolean)
    : [];

export function parseAnalysis(response: string): AIAnalysisResult {
  if (!response) {
    throw new AppError("Empty AI response.", 500);
  }

  let parsed: any;
  try {
    parsed = extractJson(response);
  } catch (error) {
    console.error("AI Parser Error:", error, response.slice(0, 300));
    throw new AppError("Invalid AI response format.", 500);
  }

  const skills = toScore(parsed.skillsScore);
  const experience = toScore(parsed.experienceScore);
  const education = toScore(parsed.educationScore);
  const language = toScore(parsed.languageScore);

  // `score` / `match` are accepted because that is what the old prompt asked
  // for: reading only `overallScore` is what pinned every candidate at 0%.
  let overall =
    toScore(parsed.overallScore) ??
    toScore(parsed.score) ??
    toScore(parsed.match) ??
    toScore(parsed.matchScore);

  if (overall === null) {
    const parts = (
      Object.keys(OVERALL_WEIGHTS) as (keyof typeof OVERALL_WEIGHTS)[]
    ).map((key) => ({
      value: { skillsScore: skills, experienceScore: experience, educationScore: education, languageScore: language }[key],
      weight: OVERALL_WEIGHTS[key],
    }));
    const present = parts.filter((p) => p.value !== null);
    if (present.length) {
      const weight = present.reduce((s, p) => s + p.weight, 0);
      overall = Math.round(
        present.reduce((s, p) => s + (p.value as number) * p.weight, 0) / weight
      );
    }
  }

  // Refuse rather than save a fabricated 0: a missing score must read as
  // "not analysed" (and be retried), never as a 0% match.
  if (overall === null) {
    console.error("AI response had no usable score:", response.slice(0, 300));
    throw new AppError("The AI response did not contain a score.", 500);
  }

  return {
    overallScore: overall,
    // Kept as given. These used to fall back to `overall`, which printed a
    // skills match the model never claimed to have measured.
    skillsScore: skills,
    experienceScore: experience,
    educationScore: education,
    languageScore: language,

    extractedSkills: toList(parsed.extractedSkills ?? parsed.matchedSkills),
    extractedLanguages: toList(parsed.extractedLanguages),
    strengths: toList(parsed.strengths),
    weaknesses: toList(parsed.weaknesses),
    recommendations: toList(parsed.recommendations),
  };
}
